import assert from 'node:assert/strict';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { createServer } from '../server.js';
import { FX_ENDPOINTS } from './fixtures/fx-endpoints.js';

type TServerOptions = NonNullable<Parameters<typeof createServer>[0]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown) {
  assert.ok(isRecord(value));

  return value;
}

function requireArray(value: unknown): unknown[] {
  assert.ok(Array.isArray(value));

  return value;
}

async function readJson(response: Response) {
  const body: unknown = await response.json();

  return requireRecord(body);
}

async function readTopWar(response: Response) {
  const body = await readJson(response);

  return {
    cart: body.cart,
    tasks: body.tasks,
    topWar: requireRecord(body.topWar),
    offers: requireArray(body.offers).map(requireRecord),
  };
}

async function withServer(
  options: TServerOptions,
  fn: (url: string) => Promise<void>,
) {
  const s = createServer({ fxEndpoints: FX_ENDPOINTS, ...options });
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));

  try {
    const address = s.address();
    assert.ok(address && typeof address === 'object');
    await fn('http://127.0.0.1:' + address.port);
  } finally {
    await new Promise<void>((resolve, reject) =>
      s.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test('HTTP cache and stale fallback', async () => {
  let now = 100000,
    calls = 0;
  await withServer(
    {
      clock: () => now,
      fetcher: async () => {
        if (++calls > 1) {
          throw Error('offline');
        }
        return {
          ok: true,
          json: async () => [
            { base: 'VND', quote: 'UAH', rate: 1 / 600, date: '2026-12-01' },
          ],
        };
      },
    },
    async (url) => {
      const get = async () => readJson(await fetch(url + '/api/rates'));
      assert.equal((await get()).status, 'fresh');
      assert.equal((await get()).status, 'cached');
      now += 61000;
      assert.equal((await get()).status, 'stale');
      assert.equal(calls, 2);
    },
  );
});
test('HTTP unavailable and validation', async () =>
  withServer(
    {
      fetcher: async () => {
        throw Error('offline');
      },
    },
    async (url) => {
      assert.equal((await fetch(url + '/api/rates')).status, 503);
      assert.equal((await fetch(url + '/api/rates?base=BAD')).status, 400);
      assert.equal((await fetch(url + '/')).status, 200);
      assert.equal((await fetch(url + '/secret')).status, 404);
    },
  ));

test('legacy rates keeps its request options and checks HTTP status before JSON', async () => {
  const timeout = AbortSignal.timeout;
  const timeouts: number[] = [];
  let requestOptions: RequestInit | undefined;
  let jsonCalls = 0;

  AbortSignal.timeout = (milliseconds) => {
    timeouts.push(milliseconds);

    return timeout(milliseconds);
  };

  try {
    await withServer(
      {
        fetcher: async (_url, options) => {
          requestOptions = options;

          return {
            ok: false,
            status: 503,
            json: async () => {
              jsonCalls++;
              throw Error('private provider response');
            },
          };
        },
      },
      async (url) => {
        const response = await fetch(url + '/api/rates');
        const body = await readJson(response);

        assert.equal(response.status, 503);
        assert.equal(body.status, 'unavailable');
        assert.equal(body.base, 'VND');
        assert.deepEqual(body.rates, { VND: { rate: 1, date: null } });
        assert.equal(typeof body.warning, 'string');
        assert.equal(requestOptions?.method, undefined);
        assert.ok(requestOptions?.signal instanceof AbortSignal);
        assert.deepEqual(timeouts, [8000]);
        assert.equal(jsonCalls, 0);
      },
    );
  } finally {
    AbortSignal.timeout = timeout;
  }
});

const ecbSdmxFixture = {
  structure: {
    dimensions: {
      series: [
        { id: 'FREQ', values: [{ id: 'D' }] },
        {
          id: 'CURRENCY',
          values: [{ id: 'USD' }, { id: 'VND' }, { id: 'UAH' }, { id: 'ZZZ' }],
        },
        { id: 'CURRENCY_DENOM', values: [{ id: 'EUR' }] },
        { id: 'EXR_TYPE', values: [{ id: 'SP00' }] },
        { id: 'EXR_SUFFIX', values: [{ id: 'A' }] },
      ],
      observation: [
        {
          id: 'TIME_PERIOD',
          values: [{ id: '2026-12-01' }, { id: '2026-12-02' }],
        },
      ],
    },
  },
  dataSets: [
    {
      series: {
        '0:0:0:0:0': { observations: { '0': [1.0], '1': [1.0] } },
        '0:1:0:0:0': { observations: { '0': [26500], '1': [26500] } },
        '0:2:0:0:0': { observations: { '0': [44], '1': [44] } },
        '0:3:0:0:0': { observations: { '0': [999], '1': [999] } },
      },
    },
  ],
};

const manualOffer = (overrides: Record<string, unknown> = {}) => ({
  exchangeId: '81300552',
  name: 'Manual offer',
  items: [{ id: 'item' }],
  nominalVnd: 235000,
  native: { currency: 'VND', amount: 235000 },
  endTimeMilli: '1798732799999',
  buyNum: 0,
  canBuyNum: 1,
  timeType: 30,
  ...overrides,
});
const manualDocument = (overrides: Record<string, unknown> = {}) => ({
  observedAt: '2020-01-01T00:00:00.000Z',
  tasks: [{ taskId: 'manual-task' }],
  cart: { exchangeList: [], expireList: [] },
  exchangePayload: { offers: [manualOffer()] },
  ...overrides,
});

const fxFetcher =
  (urls: string[] = []) =>
  async (url: string) => {
    urls.push(String(url));
    assert.match(
      String(url),
      /^https:\/\/(api\.frankfurter\.dev|data-api\.ecb\.europa\.eu)\//,
    );

    if (String(url).includes('frankfurter')) {
      return {
        ok: true,
        json: async () => ({
          base: 'EUR',
          rates: { VND: 26500, USD: 1.0, UAH: 44 },
        }),
      };
    }
    return { ok: true, json: async () => ecbSdmxFixture };
  };

interface IManualFixture {
  path: URL;
  replace: (value: unknown) => Promise<void>;
}

async function withManualFile(
  initial: unknown,
  fn: (fixture: IManualFixture) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), 'topwar-manual-'));
  const path = join(directory, 'topwar.json');

  try {
    if (initial !== undefined) {
      await writeFile(
        path,
        typeof initial === 'string' ? initial : JSON.stringify(initial),
      );
    }

    await fn({
      path: pathToFileURL(path),
      replace: async (value) => {
        const temporary = join(
          directory,
          `topwar-${Date.now()}-${Math.random()}.tmp`,
        );
        await writeFile(
          temporary,
          typeof value === 'string' ? value : JSON.stringify(value),
        );
        await rename(temporary, path);
      },
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('manual Top War JSON preserves API contract without Top War calls or credentials', async () =>
  withManualFile(manualDocument(), async ({ path }) => {
    const urls: string[] = [];
    await withServer(
      {
        topWarDataPath: path,
        clock: () => Date.parse('2026-12-02T10:00:00Z'),
        fetcher: fxFetcher(urls),
      },
      async (url) => {
        const response = await fetch(
          url + '/api/topwar-cheapest-daily?date=2026-12-02',
        );
        assert.equal(response.status, 200);
        const body = await readTopWar(response);
        assert.equal(body.topWar.status, 'fresh');
        assert.equal(body.topWar.source, 'manual-json');
        assert.equal(body.topWar.fallback, false);
        assert.equal(body.topWar.observedAt, '2020-01-01T00:00:00.000Z');
        assert.equal(body.offers[0]?.exchangeId, '81300552');
        assert.equal(body.offers[0]?.rankable, true);
        assert.deepEqual(body.tasks, [{ taskId: 'manual-task' }]);
        assert.deepEqual(body.cart, { exchangeList: [], expireList: [] });
        assert.equal(urls.length, 2);
      },
    );
  }));

test('general FX parsing accepts Frankfurter objects with ECB SDMX rates', async () =>
  withManualFile(
    manualDocument({
      exchangePayload: {
        offers: [
          manualOffer({
            nominalVnd: null,
            native: { currency: 'USD', amount: 2 },
          }),
        ],
      },
    }),
    async ({ path }) => {
      await withServer(
        {
          topWarDataPath: path,
          fetcher: async (url) => ({
            ok: true,
            json: async () =>
              String(url).includes('frankfurter')
                ? { base: 'EUR', rates: { USD: 1, VND: 26500 } }
                : ecbSdmxFixture,
          }),
        },
        async (url) => {
          const response = await fetch(
            url + '/api/topwar-cheapest-daily?date=2026-12-02',
          );
          const body = await readJson(response);
          const fx = requireRecord(body.fx);
          const offers = requireArray(body.offers).map(requireRecord);
          const firstOffer = offers[0];
          assert.ok(firstOffer);
          const conversion = requireRecord(firstOffer.conversion);

          assert.equal(fx.status, 'fresh');
          assert.equal(firstOffer.rankable, true);
          assert.equal(firstOffer.effectiveVnd, 53000);
          assert.equal(conversion.rate, 26500);
          assert.deepEqual(conversion.sources, ['Frankfurter', 'ECB']);
        },
      );
    },
  ));

test('malformed ECB payload does not create rates from a single Frankfurter source', async () =>
  withManualFile(manualDocument(), async ({ path }) =>
    withServer(
      {
        topWarDataPath: path,
        fetcher: async (url) => ({
          ok: true,
          json: async () =>
            String(url).includes('frankfurter')
              ? { base: 'EUR', rates: { USD: 1, VND: 26500 } }
              : { malformed: true },
        }),
      },
      async (url) => {
        const response = await fetch(
          url + '/api/topwar-cheapest-daily?date=2026-12-02',
        );
        const body = await readJson(response);
        const fx = requireRecord(body.fx);
        const offers = requireArray(body.offers).map(requireRecord);

        assert.equal(response.status, 200);
        assert.equal(fx.status, 'unavailable');
        assert.equal(fx.observedAt, null);
        assert.deepEqual(fx.sources, []);
        assert.equal(offers[0]?.rankable, false);
      },
    ),
  ));

test('general FX refresh preserves unavailable response shape when providers fail', async () =>
  withManualFile(manualDocument(), async ({ path }) =>
    withServer(
      {
        topWarDataPath: path,
        fetcher: async () => {
          throw Error('private provider failure');
        },
      },
      async (url) => {
        const response = await fetch(
          url + '/api/topwar-cheapest-daily?date=2026-12-02',
        );
        const body = await readJson(response);

        assert.equal(response.status, 200);
        assert.deepEqual(body.fx, {
          status: 'unavailable',
          observedAt: null,
          sources: [],
          base: 'VND',
        });
        const offers = requireArray(body.offers).map(requireRecord);
        assert.equal(offers[0]?.rankable, false);
      },
    ),
  ));

test('general FX refresh coalesces concurrent requests and retains stale response shape', async () => {
  let now = Date.parse('2026-12-02T10:00:00Z');
  let fail = false;
  let calls = 0;
  let requests = 0;

  let releaseProviders = () => {};
  let resolveRequests: () => void = () => {};
  let resolveProviders: () => void = () => {};
  let resolveSecondRefresh: () => void = () => {};

  const providerGate = new Promise<void>((resolve) => {
    releaseProviders = resolve;
  });
  const bothRequests = new Promise<void>((resolve) => {
    resolveRequests = resolve;
  });
  const providersStarted = new Promise<void>((resolve) => {
    resolveProviders = resolve;
  });
  const secondRefreshStarted = new Promise<void>((resolve) => {
    resolveSecondRefresh = resolve;
  });

  await withManualFile(manualDocument(), async ({ path }) =>
    withServer(
      {
        clock: () => {
          if (fail && calls === 4) {
            resolveSecondRefresh();
          }

          return now;
        },
        topWarDataPath: path,
        handleRequest: async (_request, _response, url) => {
          if (url.pathname === '/api/topwar-cheapest-daily') {
            requests++;

            if (requests === 3) {
              resolveRequests();
            }
            if (requests > 1) {
              await bothRequests;
            }
          }

          return false;
        },
        fetcher: async (url) => {
          calls++;

          if (fail) {
            if (calls === 4) {
              resolveProviders();
            }

            await providerGate;
            throw Error('private provider failure');
          }
          return {
            ok: true,
            json: async () =>
              String(url).includes('frankfurter')
                ? [{ base: 'VND', quote: 'USD', rate: 1 / 26500 }]
                : ecbSdmxFixture,
          };
        },
      },
      async (url) => {
        const endpoint = url + '/api/topwar-cheapest-daily?date=2026-12-02';
        const firstBody = await readJson(await fetch(endpoint));
        const firstFx = requireRecord(firstBody.fx);
        assert.equal(firstFx.status, 'fresh');
        assert.equal(calls, 2);

        now += 61000;
        fail = true;
        const pending = Promise.all([fetch(endpoint), fetch(endpoint)]);
        await bothRequests;
        await providersStarted;
        // Both handlers join the same file refresh before the second checks FX.
        await secondRefreshStarted;
        releaseProviders();
        const staleResponses = await pending;
        const staleBodies = await Promise.all(
          staleResponses.map((response) => readJson(response)),
        );

        assert.equal(calls, 4);

        for (const body of staleBodies) {
          const fx = requireRecord(body.fx);

          assert.deepEqual(Object.keys(fx).sort(), [
            'base',
            'observedAt',
            'sources',
            'status',
          ]);
          assert.equal(fx.status, 'stale');
          assert.equal(fx.observedAt, firstFx.observedAt);
          assert.deepEqual(fx.sources, ['Frankfurter', 'ECB']);
          assert.equal(fx.base, 'VND');
        }
      },
    ),
  );
});

test('manual file reload is immediate and invalid edits use labelled last-known-good data', async () =>
  withManualFile(manualDocument(), async ({ path, replace }) => {
    const urls: string[] = [];
    await withServer(
      {
        topWarDataPath: path,
        clock: () => Date.parse('2026-12-02T10:00:00Z'),
        fetcher: fxFetcher(urls),
      },
      async (url) => {
        const endpoint = url + '/api/topwar-cheapest-daily?date=2026-12-02';
        const first = await readTopWar(await fetch(endpoint));
        await replace(
          manualDocument({
            observedAt: null,
            exchangePayload: {
              offers: [
                manualOffer({
                  exchangeId: 'updated',
                  name: 'Updated',
                  unknownField: true,
                }),
              ],
            },
          }),
        );
        const updated = await readTopWar(await fetch(endpoint));
        assert.equal(updated.topWar.status, 'fresh');
        assert.equal(updated.topWar.fallback, false);
        assert.equal(updated.topWar.observedAt, null);
        assert.equal(updated.offers[0]?.exchangeId, 'updated');
        await replace('{bad json');
        const fallbackResponse = await fetch(endpoint);
        assert.equal(fallbackResponse.status, 200);
        const fallback = await readTopWar(fallbackResponse);
        assert.equal(fallback.topWar.status, 'cached');
        assert.equal(fallback.topWar.fallback, true);
        assert.equal(fallback.topWar.reason, 'MANUAL_DATA_FALLBACK');
        assert.equal(fallback.topWar.observedAt, null);
        assert.equal(fallback.topWar.loadedAt, updated.topWar.loadedAt);
        assert.equal(fallback.offers[0]?.exchangeId, 'updated');
        assert.notEqual(first.topWar.loadedAt, undefined);
      },
    );
  }));

test('initial missing, malformed, oversized, and invalid manual data fail safely before FX calls', async () => {
  const invalidDocuments = [
    undefined,
    '{bad json',
    'x'.repeat(1024 * 1024 + 1),
    {},
    manualDocument({
      exchangePayload: { offers: [manualOffer({ items: 'bad' })] },
    }),
    manualDocument({
      exchangePayload: {
        offers: [
          Object.fromEntries(
            Object.entries(manualOffer()).filter(([key]) => key !== 'timeType'),
          ),
        ],
      },
    }),
    manualDocument({
      exchangePayload: { offers: [manualOffer(), manualOffer()] },
    }),
    manualDocument({
      exchangePayload: {
        offers: [{ ...manualOffer(), native: null, nominalVnd: null }],
      },
    }),
  ];

  for (const invalid of invalidDocuments) {
    await withManualFile(invalid, async ({ path }) => {
      let calls = 0;
      await withServer(
        {
          topWarDataPath: path,
          fetcher: async () => {
            calls++;
            throw Error('FX should not run');
          },
        },
        async (url) => {
          const response = await fetch(
            url + '/api/topwar-cheapest-daily?date=2026-12-02',
          );
          assert.equal(response.status, 503);
          assert.deepEqual(await readJson(response), {
            error: {
              code: 'TOPWAR_MANUAL_DATA_UNAVAILABLE',
              message: 'Manual Top War data is unavailable',
            },
          });
          assert.equal(calls, 0);
        },
      );
    });
  }
});

test('valid empty manual catalog returns 200 and old observedAt does not make data stale', async () => {
  await withManualFile(
    manualDocument({ exchangePayload: { offers: [] }, extra: 'allowed' }),
    async ({ path }) => {
      await withServer(
        { topWarDataPath: path, fetcher: fxFetcher() },
        async (url) => {
          const response = await fetch(
            url + '/api/topwar-cheapest-daily?date=2026-12-02',
          );
          assert.equal(response.status, 200);
          const body = await readTopWar(response);
          assert.equal(body.topWar.status, 'fresh');
          assert.equal(body.offers.length, 0);
        },
      );
    },
  );
});
