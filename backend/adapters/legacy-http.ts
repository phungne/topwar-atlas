import type { Stats } from 'node:fs';
import { open, readFile, stat } from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';

import {
  aggregateFxProviderValues,
  BASE_CURRENCY,
  currencies,
  INVALID_PRICE_FILE,
  isDailyFxSnapshotStale,
  isValidIsoDate,
  normalizeRates,
  normalizeTopWarOffers,
  rankTopWarOffers,
  type TPriceOption,
} from '../../public/engine.mjs';
import type { TEstimate, TSnapshot } from '../application/pricing.types.js';
import { estimatePackages, validatePrices } from '../domain/prices.js';
import { readFxEndpoints } from '../runtime-config.js';
const files: Readonly<Record<string, string>> = {
  '/': 'index.html',
  '/app.mjs': 'app.mjs',
  '/engine.mjs': 'engine.mjs',
  '/style.css': 'style.css',
  '/gold': 'gold.html',
  '/gold.html': 'gold.html',
  '/gold.mjs': 'gold.mjs',
  '/gold-engine.mjs': 'gold-engine.mjs',
  '/gold.css': 'gold.css',
};
const MAX_TOPWAR_BYTES = 1024 * 1024;
const MAX_PRICE_BYTES = 1024 * 1024;
const MAX_GOLD_BYTES = 1024 * 1024;
const GOLD_OBSERVED_AT = '2026-12-02T11:54:00.000Z';
const goldCurrencies = [
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'KRW',
  'HKD',
  'TWD',
  'AED',
  'AUD',
  'BRL',
  'CAD',
  'CHF',
  'CLP',
  'CZK',
  'DKK',
  'EGP',
  'HUF',
  'IDR',
  'ILS',
  'INR',
  'JOD',
  'KZT',
  'MXN',
  'MYR',
  'NGN',
  'NOK',
  'NZD',
  'PHP',
  'PKR',
  'PLN',
  'QAR',
  'RON',
  'RUB',
  'SAR',
  'SEK',
  'SGD',
  'THB',
  'TRY',
  'UAH',
  BASE_CURRENCY,
  'ZAR',
];
const defaultTopWarDataPath = new URL(
  '../../data/topwar.json',
  import.meta.url,
);
const defaultPriceDataDirectory = new URL('../../data/', import.meta.url);
const defaultGoldDataPath = new URL(
  '../../data/gold-prices.json',
  import.meta.url,
);
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const nonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const fileFingerprint = (value: Stats) =>
  `${value.mtimeMs}:${value.size}:${value.ino}`;

const manualErrorCategory = (error: unknown) => {
  const code = error instanceof Error && 'code' in error ? error.code : null;

  if (code === 'ENOENT') {
    return 'FILE_MISSING';
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return 'FILE_UNREADABLE';
  }

  const allowed = new Set([
    'NOT_A_FILE',
    'FILE_TOO_LARGE',
    'FILE_CHANGED_DURING_READ',
    'MALFORMED_JSON',
    'INVALID_ROOT',
    'INVALID_OBSERVED_AT',
    'INVALID_SCHEMA',
    'INVALID_OFFER_SCHEMA',
    'INVALID_EXCHANGE_ID',
    'INVALID_NAME',
    'INVALID_ITEMS',
    'INVALID_NOMINAL_VND',
    'INVALID_NATIVE_PRICE',
    'MISSING_PRICE',
    'INVALID_END_TIME',
    'INVALID_OBSERVATION',
  ]);

  return error instanceof Error && allowed.has(error.message)
    ? error.message
    : 'MANUAL_DATA_ERROR';
};
function validateTopWarDocument(value: unknown) {
  if (!isObject(value)) {
    throw Error('INVALID_ROOT');
  }
  if (value.observedAt !== undefined && value.observedAt !== null) {
    if (
      typeof value.observedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
        value.observedAt,
      ) ||
      !Number.isFinite(Date.parse(value.observedAt))
    ) {
      throw Error('INVALID_OBSERVED_AT');
    }
  }

  if (
    !isArray(value.tasks) ||
    !isObject(value.cart) ||
    !Array.isArray(value.cart.exchangeList) ||
    !Array.isArray(value.cart.expireList) ||
    !isObject(value.exchangePayload) ||
    !isArray(value.exchangePayload.offers)
  ) {
    throw Error('INVALID_SCHEMA');
  }

  const required = [
    'exchangeId',
    'name',
    'items',
    'nominalVnd',
    'native',
    'endTimeMilli',
    'buyNum',
    'canBuyNum',
    'timeType',
  ];
  const ids = new Set();

  for (const offer of value.exchangePayload.offers) {
    if (
      !isObject(offer) ||
      required.some((key) => !Object.hasOwn(offer, key))
    ) {
      throw Error('INVALID_OFFER_SCHEMA');
    }
    if (
      typeof offer.exchangeId !== 'string' ||
      !offer.exchangeId.trim() ||
      ids.has(offer.exchangeId)
    ) {
      throw Error('INVALID_EXCHANGE_ID');
    }

    ids.add(offer.exchangeId);

    if (offer.name !== null && typeof offer.name !== 'string') {
      throw Error('INVALID_NAME');
    }
    if (!Array.isArray(offer.items)) {
      throw Error('INVALID_ITEMS');
    }
    if (offer.nominalVnd !== null && !positive(offer.nominalVnd)) {
      throw Error('INVALID_NOMINAL_VND');
    }
    if (offer.native !== null) {
      if (
        !isObject(offer.native) ||
        typeof offer.native.currency !== 'string' ||
        !currencies.includes(offer.native.currency) ||
        !positive(offer.native.amount)
      ) {
        throw Error('INVALID_NATIVE_PRICE');
      }
    }

    if (offer.nominalVnd === null && offer.native === null) {
      throw Error('MISSING_PRICE');
    }

    const endTime =
      typeof offer.endTimeMilli === 'string' && /^\d+$/.test(offer.endTimeMilli)
        ? Number(offer.endTimeMilli)
        : offer.endTimeMilli;

    if (!positive(endTime) || !Number.isFinite(new Date(endTime).getTime())) {
      throw Error('INVALID_END_TIME');
    }
    for (const key of ['buyNum', 'canBuyNum', 'timeType']) {
      if (offer[key] !== null && !nonNegative(offer[key])) {
        throw Error('INVALID_OBSERVATION');
      }
    }
  }

  const observedAt =
    typeof value.observedAt === 'string' ? value.observedAt : null;

  return {
    observedAt,
    tasks: value.tasks,
    cart: value.cart,
    exchangePayload: {
      ...value.exchangePayload,
      offers: value.exchangePayload.offers,
    },
  };
}

type TSend = (status: number, data: unknown, type?: string) => void;

type TProviderStatus =
  | 'invalid'
  | 'missing'
  | 'error'
  | 'usable'
  | 'not-requested';
type TProviderRate =
  | { status: 'usable'; rate: number }
  | { status: 'invalid' }
  | { status: 'missing' }
  | { status: 'error' };
interface IProviderAttempt {
  status: TProviderStatus;
  attemptedAt: string | null;
  completedAt: string | null;
  vndPerUnit: number | null;
}
interface IPaymentFxEvidence {
  selectedProvider: string | null;
  providers: Array<IProviderAttempt & { provider: string }>;
  lastUsable: {
    provider: string;
    attemptedAt: string | null;
    completedAt: string | null;
    vndPerUnit: number | null;
  } | null;
}
interface ICachedPaymentRate {
  selectedProvider: string;
  selectedAttemptedAt: string | null;
  selectedCompletedAt: string | null;
  updatedAt: string;
  stale: boolean;
  vndPerUnit: number | null;
  fxEvidence: IPaymentFxEvidence;
}
interface IPaymentRate {
  fxStatus: 'fresh' | 'stale' | 'unavailable';
  vndPerUnit: number | null;
  fxLastUpdatedAt: string | null;
  fxEvidence: IPaymentFxEvidence | null;
}
interface IProviderValue {
  provider: string;
  rate: number;
  stale: boolean;
  date?: string;
}
interface ITopWarObservation {
  status: string;
  source: string;
  fallback: boolean;
  reason: string | null;
  observedAt: string | null;
  loadedAt: string | null;
  checkedAt: string;
  exchangeCount: number;
  tasks: unknown;
  cart: unknown;
  exchangePayload: unknown;
}
interface IFxObservation {
  status: string;
  observedAt: string | null;
  observedMs: number;
  sources: string[];
  base: string;
  rates: ReturnType<typeof aggregateFxProviderValues>;
  reason?: string;
}
interface IRateResponse {
  status: string;
  base: string;
  rates: ReturnType<typeof normalizeRates>;
  fetchedAt?: number;
  source?: string;
  warning?: string;
}

interface ICreateServerOptions {
  clock?: () => number;
  fetcher?:
    | ((
        url: string,
        options?: RequestInit,
      ) => Promise<
        Pick<Response, 'ok'> & { status?: number; json(): Promise<unknown> }
      >)
    | undefined;
  fxEndpoints?:
    | {
        ecb?: string | undefined;
        frankfurter?: string | undefined;
        openExchangeRate?: string | undefined;
      }
    | undefined;
  goldDataPath?: URL;
  handleRequest?: (
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    send: TSend,
  ) => Promise<boolean>;
  onEstimator?: (estimator: (document?: unknown) => Promise<TEstimate>) => void;
  priceDataDirectory?: URL;
  readFxSnapshot?: () => Promise<TSnapshot | null | undefined>;
  readPriceDocument?: () => Promise<unknown>;
  topWarDataPath?: URL;
}

export function createServer({
  fetcher = fetch,
  clock = Date.now,
  topWarDataPath = defaultTopWarDataPath,
  priceDataDirectory = defaultPriceDataDirectory,
  goldDataPath = defaultGoldDataPath,
  readPriceDocument,
  readFxSnapshot,
  handleRequest,
  onEstimator,
  fxEndpoints = readFxEndpoints(process.env),
}: ICreateServerOptions = {}) {
  function frankfurterUrl(base: string, quotes: string) {
    if (!fxEndpoints.frankfurter) {
      throw Error('FX_PROVIDER_NOT_CONFIGURED');
    }

    const url = new URL(fxEndpoints.frankfurter);
    url.search = new URLSearchParams({ base, quotes })
      .toString()
      .replaceAll('%2C', ',');

    return url.href;
  }

  const cache = new Map<string, IRateResponse>(),
    pending = new Map<string, Promise<IRateResponse>>();
  const topWarCache: {
    observation: ITopWarObservation | null;
    pending: Promise<ITopWarObservation> | null;
    fingerprint: string | null;
    failure: string | null;
  } = {
    observation: null,
    pending: null,
    fingerprint: null,
    failure: null,
  };
  const fxCache: {
    observation: IFxObservation | null;
    pending: Promise<IFxObservation> | null;
  } = { observation: null, pending: null };
  const paymentFxCache: {
    lastAttemptStartedMs: number | null;
    lastAttemptEvidence: Map<string, IPaymentFxEvidence>;
    rates: Map<string, ICachedPaymentRate>;
    pending: Promise<Map<string, IPaymentRate>> | null;
  } = {
    lastAttemptStartedMs: null,
    lastAttemptEvidence: new Map(),
    rates: new Map(),
    pending: null,
  };
  const isoNow = () => new Date(clock()).toISOString();

  function safeLog(event: string, fields: Record<string, unknown> = {}) {
    console.log(JSON.stringify({ event, ...fields }));
  }
  async function loadPaymentPriceData() {
    let handle;

    try {
      if (readPriceDocument) {
        return validatePrices(await readPriceDocument(), currencies);
      }

      handle = await open(new URL('price_v2.json', priceDataDirectory), 'r');
      const before = await handle.stat();

      if (!before.isFile() || before.size > MAX_PRICE_BYTES) {
        throw Error(INVALID_PRICE_FILE);
      }

      const content = Buffer.alloc(before.size + 1);
      const { bytesRead } = await handle.read(content, 0, content.length, 0);
      const after = await handle.stat();

      if (
        bytesRead !== before.size ||
        bytesRead > MAX_PRICE_BYTES ||
        fileFingerprint(before) !== fileFingerprint(after)
      ) {
        throw Error(INVALID_PRICE_FILE);
      }

      let parsed: unknown;

      try {
        parsed = JSON.parse(content.subarray(0, bytesRead).toString('utf8'));
      } catch {
        throw Error(INVALID_PRICE_FILE);
      }
      return validatePrices(parsed, currencies);
    } catch {
      throw Error('PRICE_DATA_UNAVAILABLE');
    } finally {
      if (handle) {
        await handle.close();
      }
    }
  }
  async function loadGoldPriceData() {
    let handle;

    try {
      handle = await open(goldDataPath, 'r');
      const before = await handle.stat();

      if (!before.isFile() || before.size > MAX_GOLD_BYTES) {
        throw Error('INVALID_GOLD_FILE');
      }

      const content = Buffer.alloc(before.size + 1);
      const { bytesRead } = await handle.read(content, 0, content.length, 0);
      const after = await handle.stat();

      if (
        bytesRead !== before.size ||
        bytesRead > MAX_GOLD_BYTES ||
        fileFingerprint(before) !== fileFingerprint(after)
      ) {
        throw Error('INVALID_GOLD_FILE');
      }

      let parsed: unknown;

      try {
        parsed = JSON.parse(content.subarray(0, bytesRead).toString('utf8'));
      } catch {
        throw Error('INVALID_GOLD_FILE');
      }

      if (
        !isObject(parsed) ||
        Object.keys(parsed).length !== goldCurrencies.length ||
        goldCurrencies.some((currency) => !Object.hasOwn(parsed, currency))
      ) {
        throw Error('INVALID_GOLD_FILE');
      }
      for (const [currency, cards] of Object.entries(parsed)) {
        if (
          !goldCurrencies.includes(currency) ||
          !isArray(cards) ||
          cards.length !== 10
        ) {
          throw Error('INVALID_GOLD_FILE');
        }

        const seenCards = new Set();
        let monthlyCount = 0;

        for (const card of cards) {
          if (
            !isObject(card) ||
            Object.keys(card).length !== 4 ||
            !['price', 'gold', 'bonus', 'monthly'].every((key) =>
              Object.hasOwn(card, key),
            ) ||
            !positive(card.price) ||
            !positive(card.gold) ||
            !positive(card.bonus) ||
            typeof card.monthly !== 'boolean'
          ) {
            throw Error('INVALID_GOLD_FILE');
          }

          const expectedBonus =
            Math.round(card.gold * (card.monthly ? 1.1 : 0.05) * 100) / 100;

          if (card.bonus !== expectedBonus) {
            throw Error('INVALID_GOLD_FILE');
          }

          const fingerprint = JSON.stringify([
            card.price,
            card.gold,
            card.bonus,
            card.monthly,
          ]);

          if (seenCards.has(fingerprint)) {
            throw Error('INVALID_GOLD_FILE');
          }

          seenCards.add(fingerprint);

          if (card.monthly) {
            monthlyCount++;
          }
        }

        if (monthlyCount !== 2) {
          throw Error('INVALID_GOLD_FILE');
        }
      }
      return parsed;
    } catch {
      throw Error('GOLD_DATA_UNAVAILABLE');
    } finally {
      if (handle) {
        await handle.close();
      }
    }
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

      safeLog('fx_http_response', {
        host: URL.parse(url)?.host ?? null,
        ok: response.ok,
        status: response.status,
        durationMs: clock() - startedAt,
        payloadShape: payloadObject
          ? 'object'
          : Array.isArray(payload)
            ? 'array'
            : 'other',
        payloadKeys: payloadObject
          ? Object.keys(payload).slice(0, 20)
          : [],
      });

      if (!response.ok) {
        throw Error('UPSTREAM_UNAVAILABLE');
      }
      return payload;
    } catch (error) {
      safeLog('fx_http_response', {
        host: URL.parse(url)?.host ?? null,
        ok: false,
        status: null,
        durationMs: clock() - startedAt,
        error: error instanceof Error ? error.name : 'ERROR',
      });
      throw error;
    }
  }
  async function readTopWarDocument() {
    const handle = await open(topWarDataPath, 'r');

    try {
      const before = await handle.stat();

      if (!before.isFile()) {
        throw Error('NOT_A_FILE');
      }
      if (before.size > MAX_TOPWAR_BYTES) {
        throw Error('FILE_TOO_LARGE');
      }

      const content = Buffer.alloc(before.size + 1);
      const { bytesRead } = await handle.read(content, 0, content.length, 0);
      const after = await handle.stat();

      if (bytesRead > MAX_TOPWAR_BYTES) {
        throw Error('FILE_TOO_LARGE');
      }
      if (
        fileFingerprint(before) !== fileFingerprint(after) ||
        bytesRead !== before.size
      ) {
        throw Error('FILE_CHANGED_DURING_READ');
      }

      let parsed: unknown;

      try {
        parsed = JSON.parse(content.subarray(0, bytesRead).toString('utf8'));
      } catch {
        throw Error('MALFORMED_JSON');
      }
      return {
        document: validateTopWarDocument(parsed),
        fingerprint: fileFingerprint(after),
      };
    } finally {
      await handle.close();
    }
  }
  async function refreshTopWar() {
    if (topWarCache.pending) {
      return topWarCache.pending;
    }

    const task = (async (): Promise<ITopWarObservation> => {
      const checkedAt = isoNow();
      let currentFingerprint: string | null = null;

      try {
        const metadata = await stat(topWarDataPath);

        if (!metadata.isFile()) {
          throw Error('NOT_A_FILE');
        }
        if (metadata.size > MAX_TOPWAR_BYTES) {
          throw Error('FILE_TOO_LARGE');
        }

        currentFingerprint = fileFingerprint(metadata);

        if (currentFingerprint === topWarCache.fingerprint) {
          if (topWarCache.failure) {
            throw Error(topWarCache.failure);
          }
          if (topWarCache.observation) {
            return {
              ...topWarCache.observation,
              status: 'fresh',
              fallback: false,
              checkedAt,
            };
          }
        }

        const loaded = await readTopWarDocument();
        currentFingerprint = loaded.fingerprint;
        const document = loaded.document;
        const value = {
          status: 'fresh',
          source: 'manual-json',
          fallback: false,
          reason: null,
          observedAt: document.observedAt ?? null,
          loadedAt: isoNow(),
          checkedAt,
          exchangeCount: document.exchangePayload.offers.length,
          tasks: document.tasks,
          cart: document.cart,
          exchangePayload: document.exchangePayload,
        };
        topWarCache.observation = value;
        topWarCache.fingerprint = currentFingerprint;
        topWarCache.failure = null;
        safeLog('topwar_manual_load', {
          status: 'fresh',
          fallback: false,
          exchangeCount: value.exchangeCount,
        });

        return value;
      } catch (error) {
        const category = manualErrorCategory(error);

        if (currentFingerprint) {
          topWarCache.fingerprint = currentFingerprint;
          topWarCache.failure = category;
        }

        const old = topWarCache.observation;
        safeLog('topwar_manual_load', {
          status: old ? 'cached' : 'unavailable',
          category,
          fallback: Boolean(old),
          exchangeCount: old?.exchangeCount ?? 0,
        });

        if (old) {
          return {
            ...old,
            status: 'cached',
            source: 'manual-json',
            fallback: true,
            reason: 'MANUAL_DATA_FALLBACK',
            checkedAt,
          };
        }
        return {
          status: 'unavailable',
          source: 'manual-json',
          fallback: false,
          reason: 'TOPWAR_MANUAL_DATA_UNAVAILABLE',
          observedAt: null,
          loadedAt: null,
          checkedAt,
          exchangeCount: 0,
          tasks: [],
          cart: { exchangeList: [], expireList: [] },
          exchangePayload: null,
        };
      } finally {
        topWarCache.pending = null;
      }
    })();
    topWarCache.pending = task;

    return task;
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

        const r =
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
          values[currency] = { provider, rate: r, stale: false };
        }
      }
    }
    if (isArray(payload)) {
      for (const r of payload) {
        if (
          isObject(r) &&
          r.base &&
          typeof r.quote === 'string' &&
          currencies.includes(r.quote) &&
          Number.isFinite(Number(r.rate)) &&
          Number(r.rate) > 0
        ) {
          values[r.quote] = {
            provider,
            rate:
              r.base === BASE_CURRENCY ? 1 / Number(r.rate) : Number(r.rate),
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
      new Set(dimensions.map((d) => d.keyPosition)).size !== dimensions.length
    ) {
      return {};
    }

    const byId = Object.fromEntries(dimensions.map((d) => [d.id, d]));
    const currencyDimension = byId.CURRENCY,
      denomDimension = byId.CURRENCY_DENOM;
    const requiredDimensions = ['FREQ', 'EXR_TYPE', 'EXR_SUFFIX'];

    if (
      !currencyDimension ||
      !denomDimension ||
      requiredDimensions.some((id) => !byId[id])
    ) {
      return {};
    }

    const timeDimension = observationDimensions.find(
      (d): d is Record<string, unknown> =>
        isObject(d) && d.id === 'TIME_PERIOD',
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

  const paymentProviders = { frankfurter: 'Frankfurter', openEr: 'Open ER' };
  const emptyProviderAttempt = (status: TProviderStatus): IProviderAttempt => ({
    status,
    attemptedAt: null,
    completedAt: null,
    vndPerUnit: null,
  });
  const providerAttempt = (
    status: TProviderStatus,
    attemptedAt: string | null,
    completedAt: string | null,
    vndPerUnit: number | null = null,
  ): IProviderAttempt => ({ status, attemptedAt, completedAt, vndPerUnit });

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
  function paymentFxSnapshot(
    requestedCurrencies: string[],
  ): Map<string, IPaymentRate> {
    return new Map(
      requestedCurrencies.map<[string, IPaymentRate]>((currency) => {
        const cached = paymentFxCache.rates.get(currency);
        const fxEvidence =
          cached?.fxEvidence ??
          paymentFxCache.lastAttemptEvidence.get(currency) ??
          null;

        if (cached) {
          return [
            currency,
            {
              fxStatus: cached.stale ? 'stale' : 'fresh',
              vndPerUnit: cached.vndPerUnit,
              fxLastUpdatedAt: cached.updatedAt,
              fxEvidence,
            },
          ];
        }
        return [
          currency,
          {
            fxStatus: 'unavailable',
            vndPerUnit: null,
            fxLastUpdatedAt: null,
            fxEvidence,
          },
        ];
      }),
    );
  }
  async function refreshPaymentFx(
    requestedCurrencies: string[],
  ): Promise<Map<string, IPaymentRate>> {
    if (!requestedCurrencies.length) {
      return new Map();
    }
    if (paymentFxCache.pending) {
      await paymentFxCache.pending;

      return paymentFxSnapshot(requestedCurrencies);
    }

    if (
      paymentFxCache.lastAttemptStartedMs !== null &&
      clock() - paymentFxCache.lastAttemptStartedMs < 300000
    ) {
      return paymentFxSnapshot(requestedCurrencies);
    }

    paymentFxCache.lastAttemptStartedMs = clock();
    const task = (async () => {
      const attemptedAt = isoNow();
      const frankCurrencies = requestedCurrencies.filter(
        (currency) => currency !== 'EUR',
      );
      const frankQuotes = [
        ...new Set([...frankCurrencies, BASE_CURRENCY]),
      ].join(',');
      let frankResult: Map<string, TProviderRate>, frankCompletedAt: string;

      try {
        const payload = await fetchJson(frankfurterUrl('EUR', frankQuotes));
        frankCompletedAt = isoNow();
        frankResult = frankfurterRatesByCurrency(
          payload,
          frankCurrencies.concat(BASE_CURRENCY),
        );
      } catch {
        frankCompletedAt = isoNow();
        frankResult = new Map(
          frankCurrencies
            .concat(BASE_CURRENCY)
            .map((currency) => [currency, { status: 'error' }]),
        );
      }

      const attemptDetails = new Map<
        string,
        { Frankfurter: IProviderAttempt; openEr: IProviderAttempt }
      >();
      const fallbackCurrencies = [];

      for (const currency of requestedCurrencies) {
        let frankStatus: TProviderStatus,
          frankRate: number | null = null;

        if (currency === 'EUR') {
          // EUR is the identity quote, so its VND value is the batch's EUR→VND rate.
          const vnd = frankResult.get(BASE_CURRENCY) ?? { status: 'missing' };
          frankStatus = vnd.status;

          if (vnd.status === 'usable') {
            frankRate = vnd.rate;
          }
        } else {
          const target = frankResult.get(currency) ?? { status: 'missing' };
          const vnd = frankResult.get(BASE_CURRENCY) ?? { status: 'missing' };

          if (target.status === 'error' || vnd.status === 'error') {
            frankStatus = 'error';
          } else if (target.status === 'invalid' || vnd.status === 'invalid') {
            frankStatus = 'invalid';
          } else if (target.status === 'missing' || vnd.status === 'missing') {
            frankStatus = 'missing';
          } else {
            frankRate = vnd.rate / target.rate;
            frankStatus = positive(frankRate) ? 'usable' : 'invalid';

            if (frankStatus !== 'usable') {
              frankRate = null;
            }
          }
        }

        const frankAttempt = providerAttempt(
          frankStatus,
          attemptedAt,
          frankCompletedAt,
          frankRate,
        );
        attemptDetails.set(currency, {
          Frankfurter: frankAttempt,
          openEr: emptyProviderAttempt('not-requested'),
        });

        if (frankStatus !== 'usable') {
          fallbackCurrencies.push(currency);
        }
      }

      let openResult = new Map<string, TProviderRate>(),
        openAttemptedAt: string | null = null,
        openCompletedAt: string | null = null;

      if (fallbackCurrencies.length) {
        openAttemptedAt = isoNow();

        try {
          const payload = await fetchJson(fxEndpoints.openExchangeRate);
          openCompletedAt = isoNow();
          openResult = openErRatesByCurrency(payload, fallbackCurrencies);
        } catch {
          openCompletedAt = isoNow();
          openResult = new Map(
            fallbackCurrencies.map((currency) => [
              currency,
              { status: 'error' },
            ]),
          );
        }
      }
      for (const currency of requestedCurrencies) {
        const attempts = attemptDetails.get(currency);

        if (!attempts) {
          continue;
        }

        const fallback = openResult.get(currency);

        if (fallback) {
          attempts.openEr = providerAttempt(
            fallback.status,
            openAttemptedAt,
            openCompletedAt,
            fallback.status === 'usable' ? fallback.rate : null,
          );
        }

        const frank = attempts.Frankfurter;
        const selectedProvider =
          frank.status === 'usable'
            ? paymentProviders.frankfurter
            : attempts.openEr.status === 'usable'
              ? paymentProviders.openEr
              : null;
        const selectedRate =
          selectedProvider === paymentProviders.frankfurter
            ? frank.vndPerUnit
            : selectedProvider === paymentProviders.openEr
              ? attempts.openEr.vndPerUnit
              : null;
        const previous = paymentFxCache.rates.get(currency);
        const providers = [
          { provider: paymentProviders.frankfurter, ...frank },
          { provider: paymentProviders.openEr, ...attempts.openEr },
        ];
        const evidence = {
          selectedProvider:
            selectedProvider ?? previous?.selectedProvider ?? null,
          providers,
          lastUsable:
            !selectedProvider && previous
              ? {
                  provider: previous.selectedProvider,
                  attemptedAt: previous.selectedAttemptedAt,
                  completedAt: previous.selectedCompletedAt,
                  vndPerUnit: previous.vndPerUnit,
                }
              : null,
        };

        if (selectedProvider) {
          const updatedAt = isoNow();
          const selectedAttempt =
            selectedProvider === paymentProviders.frankfurter
              ? frank
              : attempts.openEr;
          paymentFxCache.rates.set(currency, {
            vndPerUnit: selectedRate,
            updatedAt,
            selectedProvider,
            stale: false,
            selectedAttemptedAt: selectedAttempt.attemptedAt,
            selectedCompletedAt: selectedAttempt.completedAt,
            fxEvidence: evidence,
          });
        } else if (previous) {
          previous.stale = true;
          previous.fxEvidence = evidence;
        } else {
          paymentFxCache.lastAttemptEvidence.set(currency, evidence);
        }
      }

      const stateCounts = { usable: 0, error: 0, missing: 0, invalid: 0 };

      for (const currency of requestedCurrencies) {
        const attempts = attemptDetails.get(currency);

        if (!attempts) {
          continue;
        }

        for (const attempt of [attempts.Frankfurter, attempts.openEr]) {
          if (attempt.status !== 'not-requested') {
            stateCounts[attempt.status]++;
          }
        }
      }

      safeLog('payment_fx_refresh', {
        status: 'complete',
        ...stateCounts,
        staleCurrencies: [...paymentFxCache.rates.values()].filter(
          (rate) => rate.stale,
        ).length,
        unavailableCurrencies: requestedCurrencies.filter(
          (currency) => !paymentFxCache.rates.has(currency),
        ).length,
      });

      return paymentFxSnapshot(requestedCurrencies);
    })().finally(() => {
      paymentFxCache.pending = null;
    });
    paymentFxCache.pending = task;

    return task;
  }
  async function refreshFx() {
    const old = fxCache.observation;

    if (old && clock() - old.observedMs < 60000) {
      return { ...old, status: 'cached' };
    }
    if (fxCache.pending) {
      return fxCache.pending;
    }

    const task = (async (): Promise<IFxObservation> => {
      try {
        const symbols = currencies.filter((c) => c !== BASE_CURRENCY).join(',');
        const frankUrl =
          fxEndpoints.frankfurter && frankfurterUrl('EUR', symbols);
        const ecbUrl = fxEndpoints.ecb;
        const [frankResponse, ecbResponse] = await Promise.allSettled([
          fetchJson(frankUrl),
          fetchJson(ecbUrl),
        ]);
        const providerValues: Record<string, IProviderValue[]> = {};

        for (const currency of currencies.filter((c) => c !== BASE_CURRENCY)) {
          providerValues[currency] = [];
        }
        if (frankResponse.status === 'fulfilled') {
          for (const [currency, v] of Object.entries(
            parseFrankfurter(frankResponse.value),
          )) {
            providerValues[currency]?.push(v);
          }
        }
        if (ecbResponse.status === 'fulfilled') {
          for (const [currency, v] of Object.entries(
            parseEcbSdmx(ecbResponse.value),
          )) {
            providerValues[currency]?.push(v);
          }
        }

        const aggregate = aggregateFxProviderValues(providerValues);

        if (!Object.keys(aggregate).length) {
          throw Error('FX_NO_VALID_RATES');
        }

        const value = {
          status: 'fresh',
          observedAt: isoNow(),
          observedMs: clock(),
          sources: ['Frankfurter', 'ECB'],
          base: BASE_CURRENCY,
          rates: aggregate,
        };
        fxCache.observation = value;
        safeLog('fx_refresh', { status: 'fresh', cache: 'fresh', sources: 2 });

        return value;
      } catch {
        safeLog('fx_refresh', {
          status: old ? 'stale' : 'unavailable',
          code: 'FX_SOURCE_UNAVAILABLE',
        });

        if (old && clock() - old.observedMs < 300000) {
          return { ...old, status: 'stale' };
        }
        if (old) {
          return { ...old, status: 'stale' };
        }
        return {
          status: 'unavailable',
          observedAt: null,
          observedMs: clock(),
          sources: [],
          base: BASE_CURRENCY,
          rates: {},
          reason: 'FX_SOURCE_UNAVAILABLE',
        };
      } finally {
        fxCache.pending = null;
      }
    })();
    fxCache.pending = task;

    return task;
  }
  async function rates(base: string): Promise<IRateResponse> {
    const old = cache.get(base);

    if (old?.fetchedAt !== undefined && clock() - old.fetchedAt < 60000) {
      return { ...old, status: 'cached' };
    }

    const inProgress = pending.get(base);

    if (inProgress) {
      return inProgress;
    }

    const task = (async () => {
      try {
        const response = await fetcher(
          frankfurterUrl(base, currencies.filter((c) => c !== base).join(',')),
          { signal: AbortSignal.timeout(8000) },
        );

        if (!response.ok) {
          throw Error('Upstream ' + response.status);
        }

        const value = {
          base,
          rates: normalizeRates(await response.json(), base),
          source: 'Frankfurter v2',
          fetchedAt: clock(),
          status: 'fresh',
        };
        cache.set(base, value);

        return value;
      } catch {
        if (old) {
          return {
            ...old,
            status: 'stale',
            warning: 'Không thể cập nhật nguồn tỷ giá',
          };
        }
        return {
          base,
          rates: { [base]: { rate: 1, date: null } },
          status: 'unavailable',
          warning:
            'Không kết nối được nguồn tỷ giá. Không tự thay bằng dữ liệu giả.',
        };
      } finally {
        pending.delete(base);
      }
    })();
    pending.set(base, task);

    return task;
  }
  async function createEstimate(document?: unknown) {
    const prices =
      document === undefined
        ? await loadPaymentPriceData()
        : validatePrices(document, currencies);
    const fx = await refreshPaymentFx(
      currencies.filter((currency) => currency !== BASE_CURRENCY),
    );

    return {
      schemaVersion: 2,
      generatedAt: isoNow(),
      packages: estimatePackages(prices, fx),
    };
  }
  async function savedFx() {
    const snapshot = await readFxSnapshot?.();

    return {
      capturedAt: snapshot?.capturedAt ?? null,
      options: new Map(
        (snapshot?.data.packages[0]?.options ?? []).map((option) => [
          option.currency,
          option,
        ]),
      ),
    };
  }

  onEstimator?.(createEstimate);

  const serveRequest = async (req: IncomingMessage, res: ServerResponse) => {
    const send: TSend = (
      status,
      data,
      type = 'application/json; charset=utf-8',
    ) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(
        type.startsWith('application/json') ? JSON.stringify(data) : data,
      );
    };
    try {
      const url = new URL(req.url ?? '', 'http://localhost');

      if (handleRequest && (await handleRequest(req, res, url, send))) {
        return;
      }
      if (req.method !== 'GET') {
        return send(405, {
          error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' },
        });
      }
      if (url.pathname === '/api/gold-prices') {
        let offers, pricePackages;

        try {
          offers = await loadGoldPriceData();
        } catch {
          safeLog('gold_prices_load', {
            status: 'unavailable',
            code: 'GOLD_DATA_UNAVAILABLE',
          });

          return send(503, {
            error: {
              code: 'GOLD_DATA_UNAVAILABLE',
              message: 'Gold price data is unavailable.',
            },
          });
        }
        try {
          pricePackages = await loadPaymentPriceData();
        } catch {
          return send(503, {
            error: {
              code: 'PRICE_DATA_UNAVAILABLE',
              message: 'Package price data is unavailable.',
            },
          });
        }

        const fullForeignCurrencies = currencies.filter(
          (currency) => currency !== BASE_CURRENCY,
        );
        const fxSnapshot = readFxSnapshot
          ? (await savedFx()).options
          : await refreshPaymentFx(fullForeignCurrencies);
        const fx = Object.fromEntries(
          goldCurrencies.map<
            [
              string,
              Pick<
                TPriceOption,
                'fxStatus' | 'vndPerUnit' | 'fxLastUpdatedAt' | 'fxEvidence'
              >,
            ]
          >((currency) => {
            if (currency === BASE_CURRENCY) {
              return [
                currency,
                {
                  fxStatus: 'not-required',
                  vndPerUnit: 1,
                  fxLastUpdatedAt: null,
                  fxEvidence: null,
                },
              ];
            }

            const rate = fxSnapshot.get(currency);

            return [
              currency,
              {
                fxStatus: rate?.fxStatus ?? 'unavailable',
                vndPerUnit: rate?.vndPerUnit ?? null,
                fxLastUpdatedAt: rate?.fxLastUpdatedAt ?? null,
                fxEvidence: rate?.fxEvidence ?? null,
              },
            ];
          }),
        );
        const unavailableFx = Object.values(fx).filter(
          (value) => value.fxStatus === 'unavailable',
        ).length;
        safeLog('gold_prices', {
          currencyCount: goldCurrencies.length,
          cardCount: goldCurrencies.length * 10,
          unavailableFx,
        });

        return send(200, {
          schemaVersion: 1,
          observedAt: GOLD_OBSERVED_AT,
          source: 'official-static-json',
          offers,
          fx,
          packages: [...pricePackages].map(([packageVnd, prices]) => ({
            packageVnd,
            rate: Object.fromEntries(prices),
          })),
        });
      }
      if (url.pathname === '/api/topwar-payment-estimates') {
        let estimate;

        try {
          estimate = await createEstimate();
        } catch (error) {
          if (
            !(error instanceof Error) ||
            error.message !== 'PRICE_DATA_UNAVAILABLE'
          ) {
            throw error;
          }

          safeLog('payment_prices_load', {
            status: 'unavailable',
            code: 'PRICE_DATA_UNAVAILABLE',
          });

          return send(503, {
            error: {
              code: 'PRICE_DATA_UNAVAILABLE',
              message: 'Package price data is unavailable.',
            },
          });
        }

        const optionCount = estimate.packages.reduce(
          (total, entry) => total + entry.options.length,
          0,
        );
        const unavailableFx = estimate.packages.reduce(
          (total, entry) =>
            total +
            entry.options.filter((option) => option.fxStatus === 'unavailable')
              .length,
          0,
        );
        safeLog('payment_estimates', {
          packageCount: estimate.packages.length,
          optionCount,
          unavailableFx,
        });

        return send(200, estimate);
      }
      if (url.pathname === '/api/rates') {
        const base = url.searchParams.get('base') ?? BASE_CURRENCY;

        if (!currencies.includes(base)) {
          return send(400, {
            error: {
              code: 'UNSUPPORTED_CURRENCY',
              message: 'Unsupported currency',
            },
          });
        }
        if (readFxSnapshot) {
          const { capturedAt, options } = await savedFx();
          const baseRate =
            base === BASE_CURRENCY ? 1 : options.get(base)?.vndPerUnit;
          const values: Record<string, { rate: number; date: string | null }> =
            { [base]: { rate: 1, date: null } };

          if (baseRate) {
            for (const [currency, option] of options) {
              if (currency !== base && option.vndPerUnit) {
                values[currency] = {
                  rate: option.vndPerUnit / baseRate,
                  date: option.fxLastUpdatedAt?.slice(0, 10) ?? null,
                };
              }
            }
          }

          const available = Boolean(capturedAt && baseRate);

          return send(available ? 200 : 503, {
            base,
            rates: values,
            source: 'daily-snapshot',
            fetchedAt: capturedAt ? Date.parse(capturedAt) : null,
            status: available ? 'cached' : 'unavailable',
          });
        }

        const result = await rates(base);

        return send(result.status === 'unavailable' ? 503 : 200, result);
      }
      if (url.pathname === '/api/topwar-cheapest-daily') {
        const date =
          url.searchParams.get('date') ??
          new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(clock()));

        if (!isValidIsoDate(date)) {
          return send(400, {
            error: {
              code: 'INVALID_DATE',
              message: 'Date must use YYYY-MM-DD',
            },
          });
        }

        const topWar = await refreshTopWar();

        if (topWar.status === 'unavailable') {
          return send(503, {
            error: {
              code: 'TOPWAR_MANUAL_DATA_UNAVAILABLE',
              message: 'Manual Top War data is unavailable',
            },
          });
        }

        let fx;

        if (readFxSnapshot) {
          const { capturedAt, options } = await savedFx();
          const savedRates = Object.fromEntries(
            [...options]
              .filter(
                ([, option]) =>
                  option.vndPerUnit &&
                  (option.fxStatus === 'fresh' ||
                    option.fxStatus === 'not-required'),
              )
              .map(([currency, option]) => [
                currency,
                {
                  rate: option.vndPerUnit,
                  sources: [option.fxEvidence?.selectedProvider].filter(
                    Boolean,
                  ),
                  estimated: currency !== BASE_CURRENCY,
                },
              ]),
          );
          const status = !capturedAt
            ? 'unavailable'
            : isDailyFxSnapshotStale(capturedAt, clock())
              ? 'stale'
              : 'cached';
          fx = {
            status,
            observedAt: capturedAt,
            sources: ['daily-snapshot'],
            rates: savedRates,
          };
        } else {
          fx = await refreshFx();
        }

        const normalized = normalizeTopWarOffers(topWar.exchangePayload || {});
        const ranked = rankTopWarOffers(normalized, {
          date,
          fx: fx.rates,
          topWarStatus: topWar.status,
          fxStatus: fx.status,
          calculatedAt: isoNow(),
        });
        const rankableCount = ranked.offers.filter((o) => o.rankable).length;
        safeLog('topwar_api', {
          date,
          source: topWar.source,
          fallback: topWar.fallback,
          topWarStatus: topWar.status,
          fxStatus: fx.status,
          rankableCount,
          cacheHit: topWar.status === 'cached' || fx.status === 'cached',
        });

        return send(200, {
          date,
          timezone: 'Asia/Ho_Chi_Minh',
          topWar: {
            status: topWar.status,
            source: topWar.source,
            fallback: topWar.fallback,
            reason: topWar.reason,
            observedAt: topWar.observedAt,
            loadedAt: topWar.loadedAt,
            checkedAt: topWar.checkedAt,
            exchangeCount: topWar.exchangeCount,
          },
          fx: {
            status: fx.status,
            observedAt: fx.observedAt,
            sources: fx.sources,
            base: BASE_CURRENCY,
          },
          offers: ranked.offers,
          tied: ranked.tied,
          tasks: topWar.tasks,
          cart: topWar.cart,
        });
      }

      const file = files[url.pathname];

      if (!file) {
        return send(404, {
          error: { code: 'NOT_FOUND', message: 'Not found' },
        });
      }

      send(
        200,
        await readFile(new URL('../../public/' + file, import.meta.url)),
        file.endsWith('.html')
          ? 'text/html; charset=utf-8'
          : file.endsWith('.css')
            ? 'text/css; charset=utf-8'
            : 'text/javascript; charset=utf-8',
      );
    } catch {
      safeLog('api_error', { code: 'INTERNAL_ERROR' });

      return send(500, {
        error: { code: 'INTERNAL_ERROR', message: 'Internal error' },
      });
    }
  };

  return Object.assign(http.createServer(serveRequest), { serveRequest });
}
