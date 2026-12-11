import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { currencies, validatePrices } from '../public/engine.mjs';
import { createServer } from '../server.js';
import { FX_ENDPOINTS } from './fixtures/fx-endpoints.js';

const sourcePackages = Array.from(
  validatePrices(
    JSON.parse(
      await readFile(new URL('../data/price_v2.json', import.meta.url), 'utf8'),
    ),
    currencies,
  ),
  ([denomination, rates]) => ({
    package: denomination,
    rate: Object.fromEntries(rates),
  }),
);
const benchmarkPackage = sourcePackages.find(
  (entry) => entry.package === 235000,
);
assert.ok(benchmarkPackage);
const sourcePrices = benchmarkPackage.rate;
const sourceCurrencies = Object.keys(sourcePrices);
const sourceDocument = () => structuredClone(sourcePackages);
const endpoint = '/api/topwar-payment-estimates';

interface IProviderEvidence extends Record<string, unknown> {
  provider: string;
  attemptedAt: string | null;
  completedAt: string | null;
}
interface IFxEvidence extends Record<string, unknown> {
  providers: IProviderEvidence[];
}
interface IPaymentOption {
  currency: string;
  nativeAmount: number;
  vndPerUnit: number | null;
  fxStatus: string;
  fxLastUpdatedAt: string | null;
  fxEvidence: IFxEvidence | null;
}
interface IPaymentBody {
  schemaVersion: number;
  generatedAt: string;
  packages: {
    packageVnd: number;
    packageId: string;
    options: IPaymentOption[];
  }[];
}

const requireRate = (rate: number | null | undefined): number => {
  assert.ok(typeof rate === 'number');

  return rate;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';
const isProvider = (value: unknown): value is IProviderEvidence =>
  isRecord(value) &&
  typeof value.provider === 'string' &&
  isNullableString(value.attemptedAt) &&
  isNullableString(value.completedAt);
const isEvidence = (value: unknown): value is IFxEvidence =>
  isRecord(value) &&
  isArray(value.providers) &&
  value.providers.every(isProvider);
const isOption = (value: unknown): value is IPaymentOption =>
  isRecord(value) &&
  typeof value.currency === 'string' &&
  typeof value.nativeAmount === 'number' &&
  (value.vndPerUnit === null || typeof value.vndPerUnit === 'number') &&
  typeof value.fxStatus === 'string' &&
  isNullableString(value.fxLastUpdatedAt) &&
  (value.fxEvidence === null || isEvidence(value.fxEvidence));
const isPaymentPackage = (
  value: unknown,
): value is IPaymentBody['packages'][number] =>
  isRecord(value) &&
  typeof value.packageVnd === 'number' &&
  typeof value.packageId === 'string' &&
  isArray(value.options) &&
  value.options.every(isOption);
const isPaymentBody = (value: unknown): value is IPaymentBody =>
  isRecord(value) &&
  typeof value.schemaVersion === 'number' &&
  typeof value.generatedAt === 'string' &&
  isArray(value.packages) &&
  value.packages.every(isPaymentPackage);

const requirePaymentBody = (body: unknown): IPaymentBody => {
  assert.ok(isPaymentBody(body), 'invalid payment response');

  return body;
};
const packageOptions = (payload: unknown, packageVnd = 235000) => {
  const body = requirePaymentBody(payload);
  assert.equal(body.schemaVersion, 2);
  const entry = body.packages.find((value) => value.packageVnd === packageVnd);
  assert.ok(entry, `missing package ${packageVnd}`);
  assert.equal(entry.packageId, `package-${packageVnd}-vnd`);

  return entry.options;
};

const findOption = (options: IPaymentOption[], currency: string) => {
  const option = options.find((item) => item.currency === currency);
  assert.ok(option, `missing option ${currency}`);

  return option;
};

const optionFor = (body: unknown, currency: string, packageVnd = 235000) =>
  findOption(packageOptions(body, packageVnd), currency);

const requireEvidence = (option: IPaymentOption): IFxEvidence => {
  assert.ok(option.fxEvidence);

  return option.fxEvidence;
};
const providerEvidence = (option: IPaymentOption, provider: string) => {
  const evidence = requireEvidence(option).providers.find(
    (item) => item.provider === provider,
  );
  assert.ok(evidence);

  return evidence;
};

const frankfurterPayload = (overrides: Record<string, unknown> = {}) => [
  { base: 'EUR', quote: 'VND', rate: 27000 },
  ...sourceCurrencies
    .filter(
      (currency) =>
        currency !== 'VND' &&
        currency !== 'EUR' &&
        !Object.hasOwn(overrides, currency),
    )
    .map((currency) => ({ base: 'EUR', quote: currency, rate: 1 })),
  ...Object.entries(overrides).map(([quote, rate]) => ({
    base: 'EUR',
    quote,
    rate,
  })),
];
const openErPayload = (overrides: Record<string, unknown> = {}) => ({
  result: 'success',
  base_code: 'EUR',
  rates: {
    VND: 28000,
    EUR: 1,
    ...Object.fromEntries(
      sourceCurrencies
        .filter((currency) => currency !== 'VND' && currency !== 'EUR')
        .map((currency) => [currency, 1]),
    ),
    ...overrides,
  },
});
const validFrankfurterResponse = () => ({
  ok: true,
  json: async () => frankfurterPayload(),
});

type TServerOptions = NonNullable<Parameters<typeof createServer>[0]>;
interface IPaymentServerOptions {
  prices?: unknown;
  fetcher?: TServerOptions['fetcher'];
  clock?: () => number;
}

const serverOrigin = (server: ReturnType<typeof createServer>): string => {
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  return `http://127.0.0.1:${address.port}`;
};
async function withPaymentServer(
  {
    prices = sourceDocument(),
    fetcher = async () => {
      throw Error('offline');
    },
    clock = Date.now,
  }: IPaymentServerOptions = {},
  fn: (url: string, directory: string) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), 'payment-api-'));
  let server: ReturnType<typeof createServer> | undefined;

  try {
    if (prices !== null) {
      await writeFile(
        join(directory, 'price_v2.json'),
        typeof prices === 'string' ? prices : JSON.stringify(prices),
      );
    }

    server = createServer({
      fxEndpoints: FX_ENDPOINTS,
      fetcher,
      clock,
      priceDataDirectory: pathToFileURL(`${directory}/`),
    });
    const listeningServer = server;
    await new Promise<void>((resolve) =>
      listeningServer.listen(0, '127.0.0.1', resolve),
    );
    await fn(serverOrigin(listeningServer), directory);
  } finally {
    if (server) {
      const closingServer = server;
      await new Promise<void>((resolve) =>
        closingServer.close(() => resolve()),
      );
    }

    await rm(directory, { recursive: true, force: true });
  }
}

test('v2 source returns every explicit package, exact native prices, and no-store headers', async () =>
  withPaymentServer(
    {
      fetcher: async () => {
        throw Error('upstream unavailable');
      },
    },
    async (url) => {
      const response = await fetch(url + endpoint);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = requirePaymentBody(await response.json());
      assert.match(
        body.generatedAt,
        /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d{2}:\d{2})$/,
      );
      assert.deepEqual(
        body.packages.map((entry) => entry.packageVnd),
        sourcePackages.map((entry) => entry.package),
      );

      for (const sourcePackage of sourcePackages) {
        const options = packageOptions(body, sourcePackage.package);
        assert.equal(options.length, 44);
        assert.deepEqual(
          options.map((option) => option.currency),
          sourceCurrencies,
        );

        for (const option of options) {
          const expected =
            sourcePackage.rate[option.currency] ??
            requireRate(sourcePrices[option.currency]) *
              (sourcePackage.package / 235000);
          assert.equal(option.nativeAmount, expected);

          if (option.currency === 'VND') {
            assert.deepEqual(option, {
              currency: 'VND',
              nativeAmount: sourcePackage.package,
              fxStatus: 'not-required',
              vndPerUnit: 1,
              fxLastUpdatedAt: null,
              fxEvidence: null,
            });
          } else {
            assert.equal(option.fxStatus, 'unavailable');
            assert.equal(option.vndPerUnit, null);
            assert.equal(option.fxLastUpdatedAt, null);
          }
        }
      }
    },
  ));

test('all packages reuse one currency FX refresh and preserve package-specific native prices', async () => {
  let providerCalls = 0;
  await withPaymentServer(
    {
      fetcher: async () => {
        providerCalls++;

        return validFrankfurterResponse();
      },
    },
    async (url) => {
      const body = requirePaymentBody(
        await (await fetch(url + endpoint)).json(),
      );
      const usd235 = optionFor(body, 'USD', 235000);
      const usd529 = optionFor(body, 'USD', 529000);
      assert.equal(providerCalls, 1);
      assert.equal(usd235.nativeAmount, 8.99);
      assert.equal(usd529.nativeAmount, 19.99);
      assert.equal(usd235.vndPerUnit, usd529.vndPerUnit);
      assert.deepEqual(usd235.fxEvidence, usd529.fxEvidence);
    },
  );
});

test('Frankfurter EUR-base batch has priority and usable currencies do not invoke Open ER', async () =>
  withPaymentServer(
    {
      fetcher: async (url) => {
        assert.match(
          String(url),
          /^https:\/\/api\.frankfurter\.dev\/v2\/rates\?base=EUR&quotes=/,
        );

        return validFrankfurterResponse();
      },
    },
    async (url) => {
      const response = await fetch(url + endpoint + '?ignored=1');
      assert.equal(response.status, 200);
      const options = packageOptions(await response.json());
      const usd = findOption(options, 'USD');
      const eur = findOption(options, 'EUR');
      assert.equal(usd.fxStatus, 'fresh');
      assert.equal(usd.vndPerUnit, 27000);
      assert.equal(eur.fxStatus, 'fresh');
      assert.equal(eur.vndPerUnit, 27000);
      assert.equal(requireEvidence(usd).selectedProvider, 'Frankfurter');
      assert.equal(providerEvidence(usd, 'Frankfurter').status, 'usable');
      assert.equal(providerEvidence(usd, 'Frankfurter').vndPerUnit, 27000);
      assert.equal(providerEvidence(usd, 'Open ER').status, 'not-requested');
      assert.equal(providerEvidence(usd, 'Open ER').attemptedAt, null);
      assert.equal(requireEvidence(usd).lastUsable, null);
      assert.match(providerEvidence(usd, 'Frankfurter').attemptedAt ?? '', /T/);
      assert.match(providerEvidence(usd, 'Frankfurter').completedAt ?? '', /T/);
      assert.deepEqual(Object.keys(requireEvidence(usd)), [
        'selectedProvider',
        'providers',
        'lastUsable',
      ]);
      assert.deepEqual(Object.keys(providerEvidence(usd, 'Frankfurter')), [
        'provider',
        'status',
        'attemptedAt',
        'completedAt',
        'vndPerUnit',
      ]);
      assert.ok(!('agreement' in requireEvidence(usd)));
      assert.ok(!('medianVndPerUnit' in requireEvidence(usd)));
    },
  ));

test('missing Frankfurter currencies fall back once to validated Open ER rates independently', async () =>
  withPaymentServer(
    {
      fetcher: async (url) => {
        if (String(url).startsWith('https://api.frankfurter.dev/')) {
          return {
            ok: true,
            json: async () => [
              { base: 'EUR', quote: 'VND', rate: 27000 },
              { base: 'EUR', quote: 'USD', rate: 1.1 },
            ],
          };
        }

        assert.equal(String(url), 'https://open.er-api.com/v6/latest/EUR');

        return {
          ok: true,
          json: async () => ({
            result: 'success',
            base_code: 'EUR',
            rates: { VND: 28000, EUR: 1, CHF: 2 },
          }),
        };
      },
    },
    async (url) => {
      const options = packageOptions(
        await (await fetch(url + endpoint)).json(),
      );
      const usd = findOption(options, 'USD');
      const chf = findOption(options, 'CHF');
      const hrk = findOption(options, 'HRK');
      assert.ok(Math.abs(requireRate(usd.vndPerUnit) - 27000 / 1.1) < 1e-8);
      assert.equal(requireEvidence(usd).selectedProvider, 'Frankfurter');
      assert.equal(providerEvidence(usd, 'Open ER').status, 'not-requested');
      assert.equal(chf.fxStatus, 'fresh');
      assert.equal(chf.vndPerUnit, 14000);
      assert.equal(requireEvidence(chf).selectedProvider, 'Open ER');
      assert.equal(providerEvidence(chf, 'Frankfurter').status, 'missing');
      assert.equal(providerEvidence(chf, 'Open ER').status, 'usable');
      assert.equal(providerEvidence(chf, 'Open ER').vndPerUnit, 14000);
      assert.equal(hrk.fxStatus, 'unavailable');
      assert.equal(providerEvidence(hrk, 'Frankfurter').status, 'missing');
      assert.equal(providerEvidence(hrk, 'Open ER').status, 'missing');
    },
  ));

test('invalid Frankfurter rates and failed Frankfurter requests independently use Open ER fallback', async () =>
  withPaymentServer(
    {
      fetcher: async (url) => {
        if (String(url).startsWith('https://api.frankfurter.dev/')) {
          if (String(url).includes('quotes=')) {
            return {
              ok: true,
              json: async () => [
                { base: 'EUR', quote: 'VND', rate: 27000 },
                { base: 'EUR', quote: 'USD', rate: 0 },
              ],
            };
          }

          throw Error('unexpected URL');
        }
        return { ok: true, json: async () => openErPayload({ USD: 1.2 }) };
      },
    },
    async (url) => {
      const usd = optionFor(await (await fetch(url + endpoint)).json(), 'USD');
      assert.equal(usd.fxStatus, 'fresh');
      assert.ok(Math.abs(requireRate(usd.vndPerUnit) - 28000 / 1.2) < 1e-8);
      assert.equal(providerEvidence(usd, 'Frankfurter').status, 'invalid');
      assert.equal(providerEvidence(usd, 'Open ER').status, 'usable');
    },
  ));

test('Frankfurter request errors still allow Open ER fallback; provider errors are sanitized', async () =>
  withPaymentServer(
    {
      fetcher: async (url) => {
        if (String(url).startsWith('https://api.frankfurter.dev/')) {
          throw Error('private upstream detail');
        }
        return { ok: true, json: async () => openErPayload({ USD: 1.4 }) };
      },
    },
    async (url) => {
      const usd = optionFor(await (await fetch(url + endpoint)).json(), 'USD');
      assert.equal(usd.fxStatus, 'fresh');
      assert.ok(Math.abs(requireRate(usd.vndPerUnit) - 28000 / 1.4) < 1e-8);
      assert.equal(providerEvidence(usd, 'Frankfurter').status, 'error');
      assert.equal(providerEvidence(usd, 'Open ER').status, 'usable');
      assert.ok(
        !JSON.stringify(requireEvidence(usd)).includes(
          'private upstream detail',
        ),
      );
    },
  ));

test('payment transport keeps GET timeouts, parses before HTTP status, and sanitizes JSON failures', async () => {
  const timeout = AbortSignal.timeout;
  const originalLog = console.log;
  const timeouts: number[] = [];
  const requests: Array<{
    url: string;
    options?: RequestInit | undefined;
  }> = [];
  const logs: string[] = [];

  AbortSignal.timeout = (milliseconds) => {
    timeouts.push(milliseconds);

    return timeout(milliseconds);
  };
  console.log = (...values: unknown[]) => {
    logs.push(values.map(String).join(' '));
  };

  try {
    await withPaymentServer(
      {
        fetcher: async (url, options) => {
          requests.push({ url, options });

          if (String(url).startsWith('https://api.frankfurter.dev/')) {
            return {
              ok: false,
              status: 503,
              json: async () => {
                throw new SyntaxError('sensitive provider response');
              },
            };
          }
          return { ok: true, json: async () => openErPayload() };
        },
      },
      async (url) => {
        const response = await fetch(url + endpoint);
        const body = requirePaymentBody(await response.json());
        const usd = optionFor(body, 'USD');
        const frankfurterLog = logs.find(
          (entry) =>
            entry.includes('"event":"fx_http_response"') &&
            entry.includes('"error":"SyntaxError"'),
        );

        assert.equal(response.status, 200);
        assert.equal(requireEvidence(usd).selectedProvider, 'Open ER');
        assert.equal(requests.length, 2);
        assert.match(
          requests[0]?.url ?? '',
          /^https:\/\/api\.frankfurter\.dev\//,
        );
        assert.match(requests[1]?.url ?? '', /^https:\/\/open\.er-api\.com\//);
        assert.deepEqual(
          requests.map((request) => request.options?.method),
          ['GET', 'GET'],
        );
        assert.ok(
          requests.every(
            (request) => request.options?.signal instanceof AbortSignal,
          ),
        );
        assert.deepEqual(timeouts, [8000, 8000]);
        assert.ok(frankfurterLog);
        assert.ok(!frankfurterLog.includes('sensitive provider response'));
        assert.ok(
          !JSON.stringify(body).includes('sensitive provider response'),
        );
        assert.ok(
          logs.every((entry) => !entry.includes('sensitive provider response')),
        );
      },
    );
  } finally {
    AbortSignal.timeout = timeout;
    console.log = originalLog;
  }
});

test('Open ER result/base and positive finite rate validation leave unusable currencies unavailable', async () => {
  const invalidResponses = [
    { result: 'error', base_code: 'EUR', rates: { VND: 28000, USD: 1 } },
    { result: 'success', base_code: 'USD', rates: { VND: 28000, USD: 1 } },
    { result: 'success', base_code: 'EUR', rates: { VND: 0, USD: 1 } },
    { result: 'success', base_code: 'EUR', rates: { VND: 28000, USD: 0 } },
  ];

  for (const invalidPayload of invalidResponses) {
    await withPaymentServer(
      {
        fetcher: async (url) => {
          if (String(url).startsWith('https://api.frankfurter.dev/')) {
            return {
              ok: true,
              json: async () => [{ base: 'EUR', quote: 'VND', rate: 27000 }],
            };
          }
          return { ok: true, json: async () => invalidPayload };
        },
      },
      async (url) => {
        const usd = optionFor(
          await (await fetch(url + endpoint)).json(),
          'USD',
        );
        assert.equal(usd.fxStatus, 'unavailable');
        assert.equal(usd.vndPerUnit, null);
        assert.equal(requireEvidence(usd).selectedProvider, null);
        assert.equal(providerEvidence(usd, 'Open ER').status, 'invalid');
      },
    );
  }
});

test('dual provider failure returns unavailable state with sanitized evidence', async () =>
  withPaymentServer(
    {
      fetcher: async () => {
        throw Error('secret provider response');
      },
    },
    async (url) => {
      const response = await fetch(url + endpoint);
      const body = requirePaymentBody(await response.json());
      const usd = optionFor(body, 'USD');
      assert.equal(response.status, 200);
      assert.equal(usd.fxStatus, 'unavailable');
      assert.equal(usd.vndPerUnit, null);
      assert.equal(providerEvidence(usd, 'Frankfurter').status, 'error');
      assert.equal(providerEvidence(usd, 'Open ER').status, 'error');
      assert.equal(requireEvidence(usd).selectedProvider, null);
      assert.equal(requireEvidence(usd).lastUsable, null);
      assert.ok(!JSON.stringify(body).includes('secret provider response'));
    },
  ));

test('failed refresh retains stale FX indefinitely until replacement or restart', async () => {
  let now = Date.parse('2026-12-02T10:00:00Z'),
    calls = 0;

  const fetcher = async () => {
    calls++;

    if (calls === 1) {
      return validFrankfurterResponse();
    }

    throw Error('offline');
  };

  await withPaymentServer(
    { clock: () => now, fetcher },
    async (url, directory) => {
      const get = async () =>
        optionFor(await (await fetch(url + endpoint)).json(), 'USD');
      const fresh = await get();
      now += 300000;
      const stale = await get();
      assert.equal(stale.fxStatus, 'stale');
      assert.equal(stale.vndPerUnit, fresh.vndPerUnit);
      assert.equal(stale.fxLastUpdatedAt, fresh.fxLastUpdatedAt);
      assert.equal(requireEvidence(stale).selectedProvider, 'Frankfurter');
      assert.equal(providerEvidence(stale, 'Frankfurter').status, 'error');
      assert.equal(providerEvidence(stale, 'Open ER').status, 'error');
      assert.deepEqual(requireEvidence(stale).lastUsable, {
        provider: 'Frankfurter',
        attemptedAt: providerEvidence(fresh, 'Frankfurter').attemptedAt,
        completedAt: providerEvidence(fresh, 'Frankfurter').completedAt,
        vndPerUnit: fresh.vndPerUnit,
      });
      const restartedServer = createServer({
        fxEndpoints: FX_ENDPOINTS,
        clock: () => now,
        priceDataDirectory: pathToFileURL(`${directory}/`),
        fetcher: async () => {
          throw Error('offline');
        },
      });
      await new Promise<void>((resolve) =>
        restartedServer.listen(0, '127.0.0.1', resolve),
      );

      try {
        const restarted = optionFor(
          await (
            await fetch(`${serverOrigin(restartedServer)}${endpoint}`)
          ).json(),
          'USD',
        );
        assert.equal(restarted.fxStatus, 'unavailable');
        assert.equal(requireEvidence(restarted).lastUsable, null);
      } finally {
        await new Promise<void>((resolve) =>
          restartedServer.close(() => resolve()),
        );
      }

      now += 365 * 24 * 60 * 60 * 1000;
      const veryOld = await get();
      assert.equal(veryOld.fxStatus, 'stale');
      assert.equal(veryOld.vndPerUnit, fresh.vndPerUnit);
      assert.equal(calls, 5);
    },
  );
});

test('five-minute interval starts at attempt start; concurrent requests share one in-flight attempt', async () => {
  let now = Date.parse('2026-12-02T10:00:00Z'),
    calls = 0,
    release: (() => void) | undefined,
    started: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requestStarted = new Promise<void>((resolve) => {
    started = resolve;
  });

  const fetcher = async () => {
    calls++;

    if (calls === 1) {
      return validFrankfurterResponse();
    }
    if (calls === 2) {
      assert.ok(started);
      started();
      await gate;

      return validFrankfurterResponse();
    }

    throw Error('unexpected parallel fetch');
  };

  await withPaymentServer({ clock: () => now, fetcher }, async (url) => {
    const get = async () =>
      optionFor(await (await fetch(url + endpoint)).json(), 'USD');
    assert.equal((await get()).fxStatus, 'fresh');
    now += 300000;
    const first = get();
    await requestStarted;
    now += 360000;
    const second = get();
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
    assert.equal(calls, 2);
    assert.ok(release);
    release();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a.vndPerUnit, b.vndPerUnit);
    assert.equal(a.fxStatus, 'fresh');
    assert.equal(calls, 2);
    // The next request sees five minutes measured from the delayed attempt's start,
    // not its completion, and may begin a new attempt.
    await get();
    assert.equal(calls, 4);
  });
});

test('provider calls are throttled strictly before five minutes and retried at the boundary', async () => {
  let now = Date.parse('2026-12-02T10:00:00Z'),
    calls = 0;

  const fetcher = async () => {
    calls++;

    if (calls === 1) {
      return validFrankfurterResponse();
    }

    throw Error('offline');
  };

  await withPaymentServer({ clock: () => now, fetcher }, async (url) => {
    const get = async () =>
      optionFor(await (await fetch(url + endpoint)).json(), 'USD');
    const fresh = await get();
    assert.equal(fresh.fxStatus, 'fresh');
    assert.equal(calls, 1);
    now += 299999;
    assert.equal((await get()).fxStatus, 'fresh');
    assert.equal(calls, 1);
    now += 1;
    assert.equal((await get()).fxStatus, 'stale');
    assert.equal(calls, 3);
  });
});

test('missing or malformed price source returns stable sanitized 503 and does not fetch FX', async () => {
  const missingCurrency = sourceDocument();
  const benchmark = missingCurrency.find((entry) => entry.package === 235000);
  assert.ok(benchmark);
  delete benchmark.rate.USD;
  const mismatchedVnd = sourceDocument();
  const [mismatchedEntry] = mismatchedVnd;
  assert.ok(mismatchedEntry);
  mismatchedEntry.rate.VND = 235001;
  const invalidRate = sourceDocument();
  const [invalidEntry] = invalidRate;
  assert.ok(invalidEntry);
  invalidEntry.rate.USD = 0;
  const extraCurrency = sourceDocument();
  const [extraEntry] = extraCurrency;
  assert.ok(extraEntry);
  extraEntry.rate.ABC = 1;
  const extraEntryField = sourceDocument().map((entry, index) =>
    index === 0 ? { ...entry, unknown: true } : entry,
  );
  const [firstEntry, secondEntry] = sourceDocument();
  assert.ok(firstEntry && secondEntry);
  const invalidSources = [
    null,
    '{bad json',
    [],
    ' '.repeat(1024 * 1024 + 1),
    {},
    [secondEntry],
    [...sourceDocument(), firstEntry],
    [{ package: '235000', rate: { ...sourcePrices } }],
    [{ package: 235000.5, rate: { ...sourcePrices } }],
    [{ package: 235000, rate: null }],
    missingCurrency,
    mismatchedVnd,
    invalidRate,
    extraCurrency,
    extraEntryField,
    JSON.stringify(sourceDocument()).replace(/"USD":\s*[^,}]+/, '"USD":1e309'),
  ];

  for (const prices of invalidSources) {
    let upstreamCalls = 0;
    await withPaymentServer(
      {
        prices,
        fetcher: async () => {
          upstreamCalls++;
          throw Error('must not fetch');
        },
      },
      async (url) => {
        const response = await fetch(url + endpoint);
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await response.json(), {
          error: {
            code: 'PRICE_DATA_UNAVAILABLE',
            message: 'Package price data is unavailable.',
          },
        });
        assert.equal(upstreamCalls, 0);
      },
    );
  }
});

test('price source replaced during provider refresh is consumed as a complete snapshot', async () => {
  let releaseFetches: (() => void) | undefined,
    started: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    releaseFetches = resolve;
  });
  const fetching = new Promise<void>((resolve) => {
    started = resolve;
  });
  let calls = 0;

  const fetcher = async () => {
    calls++;

    if (calls === 1) {
      assert.ok(started);
      started();
    }

    await gate;

    return validFrankfurterResponse();
  };

  await withPaymentServer({ fetcher }, async (url, directory) => {
    const pending = fetch(url + endpoint);
    await fetching;
    const updated = sourceDocument();
    const benchmark = updated.find((entry) => entry.package === 235000);
    assert.ok(benchmark);
    benchmark.rate.USD = 12.34;
    await writeFile(join(directory, 'price_v2.json'), JSON.stringify(updated));
    assert.ok(releaseFetches);
    releaseFetches();
    const oldBody = requirePaymentBody(await (await pending).json());
    assert.equal(optionFor(oldBody, 'USD').nativeAmount, sourcePrices.USD);
    const newBody = requirePaymentBody(
      await (await fetch(url + endpoint)).json(),
    );
    assert.equal(optionFor(newBody, 'USD').nativeAmount, benchmark.rate.USD);
  });
});

test('payment endpoint preserves standard method/not-found behavior and never calls Top War', async () =>
  withPaymentServer(
    {
      fetcher: async (url) => {
        assert.match(
          String(url),
          /^https:\/\/(api\.frankfurter\.dev|open\.er-api\.com)\//,
        );
        throw Error('offline');
      },
    },
    async (url) => {
      const method = await fetch(url + endpoint, { method: 'POST' });
      assert.equal(method.status, 405);
      assert.deepEqual(await method.json(), {
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' },
      });
      const missing = await fetch(url + '/api/not-a-route');
      assert.equal(missing.status, 404);
      assert.deepEqual(await missing.json(), {
        error: { code: 'NOT_FOUND', message: 'Not found' },
      });
    },
  ));
