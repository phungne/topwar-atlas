import {
  BASE_CURRENCY,
  currencies,
  isValidIsoDate,
} from '../../public/engine.mjs';

export type TFxFetcher = (
  url: string,
  options?: RequestInit,
) => Promise<
  Pick<Response, 'ok'> & { status?: number; json(): Promise<unknown> }
>;

export interface IFxProviderEndpoints {
  ecb?: string | undefined;
  frankfurter?: string | undefined;
  openExchangeRate?: string | undefined;
}

export type TProviderRate =
  | { status: 'usable'; rate: number }
  | { status: 'invalid' }
  | { status: 'missing' }
  | { status: 'error' };

export interface IProviderValue {
  provider: string;
  rate: number;
  stale: boolean;
  date?: string;
}

interface IFxProviderAdapterOptions {
  clock: () => number;
  endpoints: IFxProviderEndpoints;
  fetcher: TFxFetcher;
  log: (event: string, fields?: Record<string, unknown>) => void;
}

interface IFxProviderAdapter {
  fetchJson: (url: string | undefined) => Promise<unknown>;
  frankfurterRatesByCurrency: (
    payload: unknown,
    requestedCurrencies: string[],
  ) => Map<string, TProviderRate>;
  frankfurterUrl: (base: string, quotes: string) => string;
  openErRatesByCurrency: (
    payload: unknown,
    requestedCurrencies: string[],
  ) => Map<string, TProviderRate>;
  parseEcbSdmx: (payload: unknown) => Record<string, IProviderValue>;
  parseFrankfurter: (payload: unknown) => Record<string, IProviderValue>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export function createFxProviderAdapter({
  clock,
  endpoints,
  fetcher,
  log,
}: IFxProviderAdapterOptions): IFxProviderAdapter {
  function frankfurterUrl(base: string, quotes: string) {
    if (!endpoints.frankfurter) {
      throw Error('FX_PROVIDER_NOT_CONFIGURED');
    }

    const url = new URL(endpoints.frankfurter);
    url.search = new URLSearchParams({ base, quotes })
      .toString()
      .replaceAll('%2C', ',');

    return url.href;
  }

  async function fetchJson(url: string | undefined): Promise<unknown> {
    if (!url) {
      throw Error('FX_PROVIDER_NOT_CONFIGURED');
    }

    const startedAt = clock();

    try {
      const response = await fetcher(url, {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
      const payload = await response.json();
      const payloadObject =
        payload !== null &&
        typeof payload === 'object' &&
        !Array.isArray(payload);

      log('fx_http_response', {
        host: URL.parse(url)?.host ?? null,
        ok: response.ok,
        status: response.status,
        durationMs: clock() - startedAt,
        payloadShape: payloadObject
          ? 'object'
          : Array.isArray(payload)
            ? 'array'
            : 'other',
        payloadKeys: payloadObject ? Object.keys(payload).slice(0, 20) : [],
      });

      if (!response.ok) {
        throw Error('UPSTREAM_UNAVAILABLE');
      }
      return payload;
    } catch (error) {
      log('fx_http_response', {
        host: URL.parse(url)?.host ?? null,
        ok: false,
        status: null,
        durationMs: clock() - startedAt,
        error: error instanceof Error ? error.name : 'ERROR',
      });
      throw error;
    }
  }

  function parseFrankfurter(payload: unknown) {
    const provider = 'Frankfurter';
    const values: Record<string, IProviderValue> = {};

    if (isObject(payload) && isObject(payload.rates)) {
      const base = String(payload.base || '');

      for (const [currency, value] of Object.entries(payload.rates)) {
        if (
          !currencies.includes(currency) ||
          !Number.isFinite(Number(value)) ||
          Number(value) <= 0
        ) {
          continue;
        }

        const rate =
          base && base.toUpperCase() !== BASE_CURRENCY
            ? Number(value)
            : 1 / Number(value);

        if (base && base.toUpperCase() !== BASE_CURRENCY) {
          const vnd = Number(payload.rates.VND ?? payload.rates.vnd);

          if (vnd && currency.toUpperCase() !== BASE_CURRENCY) {
            values[currency] = {
              provider,
              rate: vnd / Number(value),
              stale: false,
            };
          }
        } else {
          values[currency] = { provider, rate, stale: false };
        }
      }
    }
    if (isArray(payload)) {
      for (const row of payload) {
        if (
          isObject(row) &&
          row.base &&
          typeof row.quote === 'string' &&
          currencies.includes(row.quote) &&
          Number.isFinite(Number(row.rate)) &&
          Number(row.rate) > 0
        ) {
          values[row.quote] = {
            provider,
            rate:
              row.base === BASE_CURRENCY
                ? 1 / Number(row.rate)
                : Number(row.rate),
            stale: false,
          };
        }
      }
    }
    return values;
  }

  function parseEcbSdmx(payload: unknown): Record<string, IProviderValue> {
    const boundedEntries = (
      value: Record<string, unknown>,
      maximum: number,
    ) => {
      const entries: Array<[string, unknown]> = [];

      for (const key in value) {
        if (!Object.hasOwn(value, key)) {
          continue;
        }
        if (entries.length >= maximum) {
          return null;
        }

        entries.push([key, value[key]]);
      }
      return entries;
    };

    if (
      !isObject(payload) ||
      !isObject(payload.structure) ||
      !isObject(payload.structure.dimensions)
    ) {
      return {};
    }

    const seriesDimensions: unknown = payload.structure.dimensions.series;
    const observationDimensions: unknown =
      payload.structure.dimensions.observation;
    const dataSets: unknown = payload.dataSets;

    if (
      !isArray(seriesDimensions) ||
      !isArray(observationDimensions) ||
      !isArray(dataSets) ||
      dataSets.length !== 1
    ) {
      return {};
    }
    if (seriesDimensions.length > 16 || observationDimensions.length > 8) {
      return {};
    }

    const dimensions = seriesDimensions
      .map((dimension, position) => {
        if (
          !isObject(dimension) ||
          typeof dimension.id !== 'string' ||
          !isArray(dimension.values) ||
          dimension.values.length > currencies.length + 8
        ) {
          return null;
        }

        const keyPosition =
          typeof dimension.keyPosition === 'number' &&
          Number.isInteger(dimension.keyPosition)
            ? dimension.keyPosition
            : position;

        if (keyPosition < 0 || keyPosition >= seriesDimensions.length) {
          return null;
        }
        return {
          id: dimension.id,
          keyPosition,
          values: dimension.values,
        };
      })
      .filter((dimension) => dimension !== null);

    if (
      dimensions.length !== seriesDimensions.length ||
      new Set(dimensions.map((dimension) => dimension.keyPosition)).size !==
        dimensions.length
    ) {
      return {};
    }

    const byId = Object.fromEntries(
      dimensions.map((dimension) => [dimension.id, dimension]),
    );
    const currencyDimension = byId.CURRENCY;
    const denomDimension = byId.CURRENCY_DENOM;
    const requiredDimensions = ['FREQ', 'EXR_TYPE', 'EXR_SUFFIX'];

    if (
      !currencyDimension ||
      !denomDimension ||
      requiredDimensions.some((id) => !byId[id])
    ) {
      return {};
    }

    const timeDimension = observationDimensions.find(
      (dimension): dimension is Record<string, unknown> =>
        isObject(dimension) && dimension.id === 'TIME_PERIOD',
    );

    if (
      !timeDimension ||
      !isArray(timeDimension.values) ||
      timeDimension.values.length > 64
    ) {
      return {};
    }

    const dataSet: unknown = dataSets[0];
    const series = isObject(dataSet) ? dataSet.series : undefined;

    if (!isObject(series)) {
      return {};
    }

    const seriesEntries = boundedEntries(series, 128);

    if (!seriesEntries) {
      return {};
    }

    const observationsByCurrency = new Map<string, Map<string, number>>();

    for (const [key, record] of seriesEntries) {
      if (typeof key !== 'string' || key.length > 128 || !isObject(record)) {
        continue;
      }

      const positions = key.split(':');

      if (
        positions.length !== dimensions.length ||
        positions.some((value) => !/^\d{1,4}$/.test(value))
      ) {
        continue;
      }
      const dimensionValue = (id: string): string | undefined => {
        const dimension = byId[id];
        const value =
          dimension?.values[Number(positions[dimension.keyPosition])];

        return isObject(value) && typeof value.id === 'string'
          ? value.id
          : undefined;
      };

      const currency = dimensionValue('CURRENCY');

      if (
        !currency ||
        (currency !== BASE_CURRENCY && !currencies.includes(currency)) ||
        dimensionValue('CURRENCY_DENOM') !== 'EUR' ||
        dimensionValue('FREQ') !== 'D' ||
        dimensionValue('EXR_TYPE') !== 'SP00' ||
        dimensionValue('EXR_SUFFIX') !== 'A'
      ) {
        continue;
      }

      const observations = record.observations;

      if (!isObject(observations)) {
        continue;
      }

      const entries = boundedEntries(observations, 64);

      if (!entries) {
        continue;
      }

      let dated = observationsByCurrency.get(currency);

      if (!dated) {
        dated = new Map();
        observationsByCurrency.set(currency, dated);
      }
      for (const [index, observation] of entries) {
        if (!/^\d{1,3}$/.test(index)) {
          continue;
        }

        const time: unknown = timeDimension.values[Number(index)];
        const date = isObject(time) ? time.id : undefined;
        const rate = Array.isArray(observation) ? Number(observation[0]) : NaN;

        if (
          typeof date !== 'string' ||
          !isValidIsoDate(date) ||
          !Number.isFinite(rate) ||
          rate <= 0
        ) {
          continue;
        }

        dated.set(date, rate);
      }
    }

    const vnd = observationsByCurrency.get(BASE_CURRENCY);

    if (!vnd) {
      return {};
    }

    const values: Record<string, IProviderValue> = {};

    for (const [currency, dated] of observationsByCurrency) {
      if (currency === BASE_CURRENCY) {
        continue;
      }

      const commonDates = [...dated.keys()]
        .filter((date) => vnd.has(date))
        .sort();
      const date = commonDates.at(-1);

      if (!date) {
        continue;
      }

      const rate = (vnd.get(date) ?? NaN) / (dated.get(date) ?? NaN);

      if (Number.isFinite(rate) && rate > 0) {
        values[currency] = { provider: 'ECB', rate, stale: false, date };
      }
    }
    return values;
  }

  function frankfurterRatesByCurrency(
    payload: unknown,
    requestedCurrencies: string[],
  ): Map<string, TProviderRate> {
    const raw = new Map<string, TProviderRate>();
    let validEnvelope = false;

    if (isArray(payload)) {
      validEnvelope = true;

      for (const row of payload) {
        if (
          isObject(row) &&
          row.quote &&
          requestedCurrencies.includes(String(row.quote).toUpperCase())
        ) {
          const currency = String(row.quote).toUpperCase();

          if (
            String(row.base ?? '').toUpperCase() !== 'EUR' ||
            !positive(row.rate)
          ) {
            raw.set(currency, { status: 'invalid' });
          } else if (!raw.has(currency)) {
            raw.set(currency, { status: 'usable', rate: row.rate });
          }
        }
      }
    } else if (
      isObject(payload) &&
      String(payload.base ?? '').toUpperCase() === 'EUR' &&
      isObject(payload.rates)
    ) {
      validEnvelope = true;

      for (const currency of requestedCurrencies) {
        if (Object.hasOwn(payload.rates, currency)) {
          const rate = payload.rates[currency];
          raw.set(
            currency,
            positive(rate) ? { status: 'usable', rate } : { status: 'invalid' },
          );
        }
      }
    }

    if (!validEnvelope) {
      return new Map(
        requestedCurrencies.map((currency) => [
          currency,
          { status: 'invalid' },
        ]),
      );
    }
    return new Map(
      requestedCurrencies.map((currency) => [
        currency,
        raw.get(currency) ?? { status: 'missing' },
      ]),
    );
  }

  function openErRatesByCurrency(
    payload: unknown,
    requestedCurrencies: string[],
  ): Map<string, TProviderRate> {
    if (
      !isObject(payload) ||
      payload.result !== 'success' ||
      payload.base_code !== 'EUR' ||
      !isObject(payload.rates)
    ) {
      return new Map(
        requestedCurrencies.map((currency) => [
          currency,
          { status: 'invalid' },
        ]),
      );
    }

    const rates = payload.rates;
    const vnd = rates.VND;

    return new Map(
      requestedCurrencies.map<[string, TProviderRate]>((currency) => {
        const target = rates[currency];

        if (!Object.hasOwn(rates, currency)) {
          return [currency, { status: 'missing' }];
        }
        if (!positive(vnd) || !positive(target)) {
          return [currency, { status: 'invalid' }];
        }

        const rate = vnd / target;

        return [
          currency,
          positive(rate) ? { status: 'usable', rate } : { status: 'invalid' },
        ];
      }),
    );
  }

  return {
    fetchJson,
    frankfurterRatesByCurrency,
    frankfurterUrl,
    openErRatesByCurrency,
    parseEcbSdmx,
    parseFrankfurter,
  };
}
