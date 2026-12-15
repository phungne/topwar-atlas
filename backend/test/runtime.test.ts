import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { triggerCaptureOnStartup } from '../../api/runtime.js';
import {
  BENCHMARK_VND,
  currencies,
  isDailyFxSnapshotStale,
} from '../../public/engine.mjs';
import { FX_ENDPOINTS } from '../../test/fixtures/fx-endpoints.js';
import { openStore } from '../adapters/sqlite.js';
import { openTursoStore } from '../adapters/turso.js';
import { nextCaptureAt } from '../application/pricing.js';
import { validatePrices } from '../domain/prices.js';
import { buildServer } from '../index.js';

const source: unknown = JSON.parse(
  await readFile(new URL('../../data/price_v2.json', import.meta.url), 'utf8'),
);
const packages = validatePrices(source, currencies);
const benchmarkRates = packages.get(BENCHMARK_VND);
assert.ok(benchmarkRates);
const benchmark = {
  package: BENCHMARK_VND,
  rate: Object.fromEntries(benchmarkRates),
};
const frankfurter = [...benchmarkRates.keys()]
  .filter((code) => code !== 'EUR')
  .map((quote) => ({
    base: 'EUR',
    quote,
    rate: quote === 'VND' ? 27000 : 1,
  }));
const adminUser = 'operator';

function changedDocument() {
  const document = Array.from(packages, ([denomination, rate]) => ({
    package: denomination,
    rate: Object.fromEntries(rate),
  }));
  const [first] = document;
  assert.ok(first);
  first.rate.USD = 2.1;

  return document;
}

function field(value: unknown, key: string): unknown {
  assert.ok(isRecord(value));

  return value[key];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function list(value: unknown): unknown[] {
  assert.ok(isList(value));

  return value;
}

async function payload(response: Response): Promise<unknown> {
  return response.json();
}

function cookie(header: string | null | undefined): string {
  const value = header?.split(';')[0];
  assert.ok(value);

  return value;
}

test('SQLite and libSQL roll back session replacement when its audit write fails', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-session-'));
  const sqlitePath = join(directory, 'sqlite.db');
  const libsqlPath = join(directory, 'libsql.db');
  const sqlite = openStore(sqlitePath);

  try {
    const libsql = await openTursoStore({
      url: pathToFileURL(libsqlPath).href,
    });

    try {
      for (const { store, path } of [
        { store: sqlite, path: sqlitePath },
        { store: libsql, path: libsqlPath },
      ]) {
        const db = new DatabaseSync(path);

        try {
          db.exec(`
            CREATE TRIGGER reject_test_audit BEFORE INSERT ON access_events
            WHEN NEW.session_id = 'new-id'
            BEGIN
              SELECT RAISE(ABORT, 'test audit write failed');
            END
          `);
        } finally {
          db.close();
        }

        const audit = {
          at: '2026-12-06T00:00:00Z',
          sessionId: 'old-id',
          event: 'login_succeeded',
          account: adminUser,
          entry: '/api/login',
          source: null,
          network: null,
        };
        await store.changeSession({
          next: {
            hash: 'old',
            id: 'old-id',
            account: adminUser,
            expiresAt: 100,
          },
          audit,
        });
        await assert.rejects(
          async () =>
            store.changeSession({
              previousHash: 'old',
              next: {
                hash: 'new',
                id: 'new-id',
                account: adminUser,
                expiresAt: 100,
              },
              audit: { ...audit, sessionId: 'new-id' },
            }),
          /test audit write failed/,
        );
        assert.equal((await store.session('old', 0))?.id, 'old-id');
        assert.equal(await store.session('new', 0), undefined);
      }
    } finally {
      libsql.close();
    }
  } finally {
    sqlite.close();
    await rm(directory, { recursive: true, force: true });
  }
});
const adminPassword = 'fixture-only-long-password';

test('catalog validation preserves the server error code and first invalid field', () => {
  const currencies = Object.keys(benchmark.rate);
  const cases = [
    [[benchmark, benchmark], 'packages.1.package'],
    [[{ package: 1, rate: { VND: 1 } }], 'benchmark'],
    [
      [{ ...benchmark, rate: { ...benchmark.rate, ZZZ: 1 } }],
      'packages.0.rate.ZZZ',
    ],
    [
      [
        {
          ...benchmark,
          rate: { ...benchmark.rate, USD: Number.MAX_SAFE_INTEGER + 1 },
        },
      ],
      'packages.0.rate.USD',
    ],
    [
      [
        { ...benchmark, rate: { ...benchmark.rate, USD: Number.MIN_VALUE } },
        { package: 1, rate: { VND: 1 } },
      ],
      'packages.1.rate.USD',
    ],
  ];

  for (const [catalog, field] of cases) {
    assert.throws(() => validatePrices(catalog, currencies), {
      message: 'INVALID_PRICE_FILE',
      field,
    });
  }
});

test('daily FX remains current through the next capture window', () => {
  const capturedAt = '2026-12-04T20:35:00Z';
  assert.equal(
    nextCaptureAt(Date.parse(capturedAt)),
    Date.parse('2026-12-05T20:00:00Z'),
  );
  assert.equal(
    isDailyFxSnapshotStale(capturedAt, Date.parse('2026-12-05T20:59:59Z')),
    false,
  );
  assert.equal(
    isDailyFxSnapshotStale(capturedAt, Date.parse('2026-12-05T21:00:00Z')),
    true,
  );
});

test('startup capture trigger preserves capture results and handles failures', async () => {
  let forced = false;
  await triggerCaptureOnStartup({
    capture: async (force) => {
      forced = force === true;

      return 'captured';
    },
  });
  assert.equal(forced, true);
  await triggerCaptureOnStartup({
    capture: async () => 'already-captured',
  });
  await triggerCaptureOnStartup({
    capture: async () => {
      throw new Error('fixture failure');
    },
  });
});

test('forced restart capture bypasses the scheduled window', async () => {
  let upstreamCalls = 0;
  const app = await fixture({
    dbPath: ':memory:',
    clock: () => Date.parse('2026-12-04T19:59:59Z'),
    fetcher: async () => {
      upstreamCalls++;

      return Response.json(frankfurter);
    },
  });

  try {
    assert.equal(await app.capture(true), 'captured');
    assert.equal(upstreamCalls, 1);
    assert.equal(await app.capture(true), 'already-captured');
  } finally {
    await app.close();
  }
});

test('forced restart capture retries after an earlier attempt claim', async () => {
  let upstreamCalls = 0;
  const app = await fixture({
    dbPath: ':memory:',
    clock: () => Date.parse('2026-12-04T20:00:00Z'),
    fetcher: async () => {
      upstreamCalls++;
      throw new Error('upstream unavailable');
    },
  });

  try {
    assert.equal(await app.capture(), 'upstream-unavailable');
    assert.equal(await app.capture(), 'already-attempted');
    assert.equal(await app.capture(true), 'upstream-unavailable');
    assert.equal(upstreamCalls, 2);
  } finally {
    await app.close();
  }
});

test('long history can sample time buckets without deleting snapshots', async () => {
  const store = openStore(':memory:');
  const at = (slot: number) => new Date(slot).toISOString();

  try {
    await store.seed(source, at(0));

    for (const slot of [0, 100, 200, 400]) {
      await store.addSnapshot(slot, 1, at(slot), {
        schemaVersion: 2,
        generatedAt: at(slot),
        packages: [],
      });
    }

    assert.deepEqual(
      (await store.history(at(0), at(400), 200)).map((point) =>
        Date.parse(point.capturedAt),
      ),
      [100, 200, 400],
    );
    assert.deepEqual(
      (await store.history(at(0), at(400), 100)).map((point) =>
        Date.parse(point.capturedAt),
      ),
      [0, 100, 200, 400],
    );
  } finally {
    store.close();
  }
});

async function fixture(options: Parameters<typeof buildServer>[0] = {}) {
  const instance = await buildServer({
    fxEndpoints: FX_ENDPOINTS,
    dbPath: ':memory:',
    adminUser,
    adminPassword,
    ...options,
  });
  instance.server.listen(0, '127.0.0.1');
  await once(instance.server, 'listening');
  const address = instance.server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    ...instance,
    origin,
    request: (path: string, init?: RequestInit) => fetch(origin + path, init),
  };
}

test('libSQL adapter keeps snapshot history and atomically versions price edits', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-libsql-'));
  const storage = await openTursoStore({
    url: pathToFileURL(join(directory, 'data.db')).href,
  });
  let app;

  try {
    app = await fixture({
      storage,
      clock: () => Date.parse('2026-12-04T20:00:00Z'),
      fetcher: async () => Response.json(frankfurter),
    });
    assert.equal(await app.capture(), 'captured');
    assert.equal(await app.capture(), 'already-captured');
    const at = new Date().toISOString();
    const document = changedDocument();
    assert.equal(
      await storage.updatePrices({
        document,
        expectedRevision: 1,
        at,
        account: adminUser,
        sessionId: 'fixture',
      }),
      2,
    );
    assert.equal(
      await storage.updatePrices({
        document: source,
        expectedRevision: 1,
        at,
        account: adminUser,
        sessionId: 'fixture',
      }),
      null,
    );
    assert.deepEqual((await storage.currentPrices())?.document, document);
    const auditDatabase = new DatabaseSync(join(directory, 'data.db'));

    try {
      const audit = auditDatabase
        .prepare(
          'SELECT account, session_id, previous_revision, revision FROM access_events WHERE event=?',
        )
        .all('prices_updated');
      assert.deepEqual(
        audit.map((row) => ({ ...row })),
        [
          {
            account: adminUser,
            session_id: 'fixture',
            previous_revision: 1,
            revision: 2,
          },
        ],
      );
    } finally {
      auditDatabase.close();
    }

    assert.equal(
      field(
        await payload(await app.request('/api/topwar-payment-estimates')),
        'priceRevision',
      ),
      1,
    );
    assert.equal(
      list(
        field(
          await payload(await app.request('/api/history?range=1w')),
          'snapshots',
        ),
      ).length,
      1,
    );
  } finally {
    if (app) {
      await app.close();
    }

    await rm(directory, { recursive: true, force: true });
  }
});

test('daily capture accepts only the 03:00 hour in Vietnam and reads never refresh', async () => {
  let now = Date.parse('2026-12-04T19:59:59Z');
  let upstreamCalls = 0;
  let offline = false;
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-runtime-'));
  const dbPath = join(directory, 'runtime.sqlite');
  const options = {
    dbPath,
    clock: () => now,
    fetcher: async () => {
      upstreamCalls++;

      if (offline) {
        throw new Error('offline');
      }
      return Response.json(frankfurter);
    },
  };
  let app;

  try {
    app = await fixture(options);
    assert.equal(
      (await app.request('/api/topwar-payment-estimates')).status,
      503,
    );
    await app.request('/api/gold-prices');
    assert.equal((await app.request('/api/rates')).status, 503);
    assert.equal(await app.capture(), 'outside-capture-window');
    assert.equal(upstreamCalls, 0);
    now += 1000;
    assert.deepEqual(await Promise.all([app.capture(), app.capture()]), [
      'captured',
      'captured',
    ]);
    assert.equal(await app.capture(), 'already-captured');
    assert.equal(upstreamCalls, 1);
    const latest = await payload(
      await app.request('/api/topwar-payment-estimates'),
    );
    assert.equal(field(latest, 'capturedAt'), '2026-12-04T20:00:00.000Z');
    assert.equal(field(latest, 'priceRevision'), 1);
    now += 3_600_000;
    assert.equal(await app.capture(), 'outside-capture-window');
    const gold = await payload(await app.request('/api/gold-prices'));
    assert.equal(field(field(field(gold, 'fx'), 'USD'), 'vndPerUnit'), 27000);
    const rates = await payload(await app.request('/api/rates'));
    assert.equal(field(field(field(rates, 'rates'), 'USD'), 'rate'), 27000);
    await app.request('/api/topwar-cheapest-daily');
    assert.equal(upstreamCalls, 1);
    now += 23 * 3_600_000;
    offline = true;
    assert.equal(await app.capture(), 'upstream-unavailable');
    const failedCalls = upstreamCalls;
    assert.equal(await app.capture(), 'already-attempted');
    assert.equal(upstreamCalls, failedCalls);
    assert.deepEqual(
      await (await app.request('/api/topwar-payment-estimates')).json(),
      latest,
    );
    const history = await payload(
      await app.request('/api/history?range=3d&currency=USD'),
    );
    assert.equal(field(history, 'intervalMs'), 86_400_000);
    const snapshots = list(field(history, 'snapshots'));
    assert.equal(snapshots.length, 1);
    const [firstPackage] = list(field(field(snapshots[0], 'data'), 'packages'));
    assert.deepEqual(
      list(field(firstPackage, 'options')).map((option) =>
        field(option, 'currency'),
      ),
      ['USD'],
    );
    assert.equal((await app.request('/api/history?range=invalid')).status, 400);
    await app.close();
    app = await fixture(options);
    assert.equal(await app.capture(), 'already-attempted');
    assert.equal(upstreamCalls, failedCalls);
    assert.deepEqual(
      await (await app.request('/api/topwar-payment-estimates')).json(),
      latest,
    );
  } finally {
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('public visits are logged and only same-origin authenticated operators with the current revision can edit', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-audit-'));
  const dbPath = join(directory, 'runtime.sqlite');
  const app = await fixture({ dbPath });

  try {
    const landing = await app.request('/?view=history&secret=never-log', {
      headers: {
        referer: 'https://ref.example/sensitive?secret=never-log',
        'x-forwarded-for': '10.20.30.40',
      },
    });
    const visitCookie = cookie(landing.headers.get('set-cookie'));
    const revisionRoute = '/api/admin/prices';
    const headers = {
      origin: app.origin,
      'content-type': 'application/json',
      cookie: visitCookie,
    };
    assert.equal((await app.request(revisionRoute)).status, 401);
    const malformed = await app.request('/api/login', {
      method: 'POST',
      headers,
      body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.equal(
      field(field(await payload(malformed), 'error'), 'code'),
      'INVALID_JSON',
    );
    assert.equal(
      (
        await app.request('/api/login', {
          method: 'POST',
          headers: { ...headers, origin: 'https://third-party.example' },
          body: JSON.stringify({
            username: adminUser,
            password: adminPassword,
          }),
        })
      ).status,
      403,
    );
    const login = await app.request('/api/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ username: adminUser, password: adminPassword }),
    });
    assert.equal(login.status, 200);
    const authCookie = cookie(
      login.headers
        .getSetCookie()
        .find((value) => value.startsWith('topup_auth=')),
    );
    const authenticated = { ...headers, cookie: authCookie };
    const unsafeRevision = await app.request(revisionRoute, {
      method: 'PUT',
      headers: { ...authenticated, 'if-match': '"9007199254740993"' },
      body: '[]',
    });
    assert.equal(unsafeRevision.status, 400);
    assert.equal(
      field(field(await payload(unsafeRevision), 'error'), 'code'),
      'INVALID_PRICE_REVISION',
    );
    const prices = await app.request(revisionRoute, { headers: authenticated });
    assert.equal(prices.headers.get('etag'), '"1"');
    assert.deepEqual(await prices.json(), source);
    const edit = (document: unknown) =>
      app.request(revisionRoute, {
        method: 'PUT',
        headers: { ...authenticated, 'if-match': '"1"' },
        body: JSON.stringify(document),
      });
    assert.equal((await edit([])).status, 400);
    const document = changedDocument();
    assert.equal((await edit(document)).status, 200);
    assert.equal((await edit(source)).status, 409);
    const newest = await app.request(revisionRoute, { headers: authenticated });
    assert.equal(newest.headers.get('etag'), '"2"');
    assert.deepEqual(await newest.json(), document);
    assert.equal(
      (
        await app.request('/api/logout', {
          method: 'POST',
          headers: authenticated,
        })
      ).status,
      200,
    );
    assert.equal(
      (await app.request(revisionRoute, { headers: authenticated })).status,
      401,
    );
    const db = new DatabaseSync(dbPath);

    try {
      const events = db
        .prepare('SELECT * FROM access_events ORDER BY id')
        .all();
      const visit = events.find((event) => event.event === 'visit');
      assert.ok(visit);
      assert.equal(visit.entry, '/?view=history');
      assert.equal(visit.source, 'ref.example');
      assert.equal(visit.network, '127.0.0.0/24');
      const edited = events.find((event) => event.event === 'prices_updated');
      assert.ok(edited);
      assert.equal(edited.account, adminUser);
      assert.equal(edited.previous_revision, 1);
      assert.equal(edited.revision, 2);
      const token = authCookie.split('=')[1];
      assert.ok(token);
      assert.equal(JSON.stringify(events).includes(token), false);
    } finally {
      db.close();
    }
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('frontend locale resources are served as static JSON', async () => {
  const app = await fixture();

  try {
    const response = await app.request('/locales/vi-VN/translation.json');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/json/);
    assert.match(await response.text(), /"compare": "So sánh giá"/);
  } finally {
    await app.close();
  }
});
