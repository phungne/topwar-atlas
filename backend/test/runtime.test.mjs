import { FX_ENDPOINTS } from '../../test/fixtures/fx-endpoints.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { buildServer } from '../index.mjs';
import { nextCaptureAt } from '../application/pricing.mjs';
import { isDailyFxSnapshotStale } from '../../public/engine.mjs';
import { openStore } from '../adapters/sqlite.mjs';
import { openTursoStore } from '../adapters/turso.mjs';
import { validatePrices } from '../domain/prices.mjs';

const source = JSON.parse(await readFile(new URL('../../data/price_v2.json', import.meta.url), 'utf8'));
const benchmark = source.find(entry => entry.package === 235000);
const frankfurter = Object.keys(benchmark.rate).filter(code => code !== 'EUR').map(quote => ({
  base: 'EUR', quote, rate: quote === 'VND' ? 27000 : 1,
}));
const adminUser = 'operator';

test('SQLite and libSQL roll back session replacement when its audit write fails', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-session-'));
  const sqlite = openStore(':memory:');
  try {
    const libsql = await openTursoStore({ url: pathToFileURL(join(directory, 'session.db')).href });
    try {
      for (const store of [sqlite, libsql]) {
        const audit = { at: '2026-12-06T00:00:00Z', sessionId: 'old-id', event: 'login_succeeded',
          account: adminUser, entry: '/api/login', source: null, network: null };
        await store.changeSession({ next: { hash: 'old', id: 'old-id', account: adminUser, expiresAt: 100 }, audit });
        await assert.rejects(async () => store.changeSession({
          previousHash: 'old', next: { hash: 'new', id: 'new-id', account: adminUser, expiresAt: 100 },
          audit: { ...audit, at: null, sessionId: 'new-id' },
        }));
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
    [[{ ...benchmark, rate: { ...benchmark.rate, ZZZ: 1 } }], 'packages.0.rate.ZZZ'],
    [[{ ...benchmark, rate: { ...benchmark.rate, USD: Number.MAX_SAFE_INTEGER + 1 } }], 'packages.0.rate.USD'],
    [[{ ...benchmark, rate: { ...benchmark.rate, USD: Number.MIN_VALUE } },
      { package: 1, rate: { VND: 1 } }], 'packages.1.rate.USD'],
  ];
  for (const [catalog, field] of cases) {
    assert.throws(() => validatePrices(catalog, currencies), {
      message: 'INVALID_PRICE_FILE', field,
    });
  }
});

test('daily FX remains current through the next capture window', () => {
  const capturedAt = '2026-12-04T20:35:00Z';
  assert.equal(nextCaptureAt(Date.parse(capturedAt)), Date.parse('2026-12-05T20:00:00Z'));
  assert.equal(isDailyFxSnapshotStale(capturedAt, Date.parse('2026-12-05T20:59:59Z')), false);
  assert.equal(isDailyFxSnapshotStale(capturedAt, Date.parse('2026-12-05T21:00:00Z')), true);
});

test('long history can sample time buckets without deleting snapshots', () => {
  const store = openStore(':memory:');
  const at = slot => new Date(slot).toISOString();
  try {
    store.seed(source, at(0));
    for (const slot of [0, 100, 200, 400]) store.addSnapshot(slot, 1, at(slot), { slot });
    assert.deepEqual(store.history(at(0), at(400), 200).map(point => point.data.slot), [100, 200, 400]);
    assert.deepEqual(store.history(at(0), at(400), 100).map(point => point.data.slot), [0, 100, 200, 400]);
  } finally {
    store.close();
  }
});

async function fixture(options) {
  const instance = await buildServer({ fxEndpoints: FX_ENDPOINTS, dbPath: ':memory:', adminUser, adminPassword, ...options });
  instance.server.listen(0, '127.0.0.1');
  await once(instance.server, 'listening');
  const origin = `http://127.0.0.1:${instance.server.address().port}`;
  return { ...instance, origin, request: (path, init) => fetch(origin + path, init) };
}

test('libSQL adapter keeps snapshot history and atomically versions price edits', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'game-topup-libsql-'));
  const storage = await openTursoStore({ url: pathToFileURL(join(directory, 'data.db')).href });
  let app;
  try {
    app = await fixture({ storage, clock: () => Date.parse('2026-12-04T20:00:00Z'),
      fetcher: async () => ({ ok: true, json: async () => frankfurter }) });
    assert.equal(await app.capture(), 'captured');
    assert.equal(await app.capture(), 'already-captured');
    const at = new Date().toISOString();
    const document = structuredClone(source);
    document[0].rate.USD = 2.1;
    assert.equal(await storage.updatePrices({ document, expectedRevision: 1, at, account: adminUser, sessionId: 'fixture' }), 2);
    assert.equal(await storage.updatePrices({ document: source, expectedRevision: 1, at, account: adminUser, sessionId: 'fixture' }), null);
    assert.deepEqual((await storage.currentPrices()).document, document);
    const auditDatabase = new DatabaseSync(join(directory, 'data.db'));
    try {
      const audit = auditDatabase.prepare(
        'SELECT account, session_id, previous_revision, revision FROM access_events WHERE event=?',
      ).all('prices_updated');
      assert.deepEqual(audit.map(row => ({ ...row })), [
        { account: adminUser, session_id: 'fixture', previous_revision: 1, revision: 2 },
      ]);
    } finally {
      auditDatabase.close();
    }
    assert.equal((await (await app.request('/api/topwar-payment-estimates')).json()).priceRevision, 1);
    assert.equal((await (await app.request('/api/history?range=1w')).json()).snapshots.length, 1);
  } finally {
    if (app) await app.close();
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
    dbPath, clock: () => now,
    fetcher: async () => {
      upstreamCalls++;
      if (offline) throw new Error('offline');
      return { ok: true, json: async () => frankfurter };
    },
  };
  let app;
  try {
    app = await fixture(options);
    assert.equal((await app.request('/api/topwar-payment-estimates')).status, 503);
    await app.request('/api/gold-prices');
    assert.equal((await app.request('/api/rates')).status, 503);
    assert.equal(await app.capture(), 'outside-capture-window');
    assert.equal(upstreamCalls, 0);
    now += 1000;
    assert.deepEqual(await Promise.all([app.capture(), app.capture()]), ['captured', 'captured']);
    assert.equal(await app.capture(), 'already-captured');
    assert.equal(upstreamCalls, 1);
    const latest = await (await app.request('/api/topwar-payment-estimates')).json();
    assert.equal(latest.capturedAt, '2026-12-04T20:00:00.000Z');
    assert.equal(latest.priceRevision, 1);
    now += 3_600_000;
    assert.equal(await app.capture(), 'outside-capture-window');
    const gold = await (await app.request('/api/gold-prices')).json();
    assert.equal(gold.fx.USD.vndPerUnit, 27000);
    const rates = await (await app.request('/api/rates')).json();
    assert.equal(rates.rates.USD.rate, 27000);
    await app.request('/api/topwar-cheapest-daily');
    assert.equal(upstreamCalls, 1);
    now += 23 * 3_600_000;
    offline = true;
    assert.equal(await app.capture(), 'upstream-unavailable');
    const failedCalls = upstreamCalls;
    assert.equal(await app.capture(), 'already-attempted');
    assert.equal(upstreamCalls, failedCalls);
    assert.deepEqual(await (await app.request('/api/topwar-payment-estimates')).json(), latest);
    const history = await (await app.request('/api/history?range=3d&currency=USD')).json();
    assert.equal(history.intervalMs, 86_400_000);
    assert.equal(history.snapshots.length, 1);
    assert.deepEqual(history.snapshots[0].data.packages[0].options.map(option => option.currency), ['USD']);
    assert.equal((await app.request('/api/history?range=invalid')).status, 400);
    await app.close();
    app = await fixture(options);
    assert.equal(await app.capture(), 'already-attempted');
    assert.equal(upstreamCalls, failedCalls);
    assert.deepEqual(await (await app.request('/api/topwar-payment-estimates')).json(), latest);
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
      headers: { referer: 'https://ref.example/sensitive?secret=never-log', 'x-forwarded-for': '10.20.30.40' },
    });
    const visitCookie = landing.headers.get('set-cookie').split(';')[0];
    const revisionRoute = '/api/admin/prices';
    const headers = { origin: app.origin, 'content-type': 'application/json', cookie: visitCookie };
    assert.equal((await app.request(revisionRoute)).status, 401);
    const malformed = await app.request('/api/login', { method: 'POST', headers, body: '{' });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, 'INVALID_JSON');
    assert.equal((await app.request('/api/login', {
      method: 'POST', headers: { ...headers, origin: 'https://third-party.example' },
      body: JSON.stringify({ username: adminUser, password: adminPassword }),
    })).status, 403);
    const login = await app.request('/api/login', {
      method: 'POST', headers, body: JSON.stringify({ username: adminUser, password: adminPassword }),
    });
    assert.equal(login.status, 200);
    const authCookie = login.headers.getSetCookie().find(value => value.startsWith('topup_auth=')).split(';')[0];
    const authenticated = { ...headers, cookie: authCookie };
    const unsafeRevision = await app.request(revisionRoute, {
      method: 'PUT', headers: { ...authenticated, 'if-match': '"9007199254740993"' }, body: '[]',
    });
    assert.equal(unsafeRevision.status, 400);
    assert.equal((await unsafeRevision.json()).error.code, 'INVALID_PRICE_REVISION');
    const prices = await app.request(revisionRoute, { headers: authenticated });
    assert.equal(prices.headers.get('etag'), '"1"');
    assert.deepEqual(await prices.json(), source);
    const edit = document => app.request(revisionRoute, {
      method: 'PUT', headers: { ...authenticated, 'if-match': '"1"' }, body: JSON.stringify(document),
    });
    assert.equal((await edit([])).status, 400);
    const document = structuredClone(source);
    document[0].rate.USD = 2.1;
    assert.equal((await edit(document)).status, 200);
    assert.equal((await edit(source)).status, 409);
    const newest = await app.request(revisionRoute, { headers: authenticated });
    assert.equal(newest.headers.get('etag'), '"2"');
    assert.deepEqual(await newest.json(), document);
    assert.equal((await app.request('/api/logout', { method: 'POST', headers: authenticated })).status, 200);
    assert.equal((await app.request(revisionRoute, { headers: authenticated })).status, 401);
    const db = new DatabaseSync(dbPath);
    try {
      const events = db.prepare('SELECT * FROM access_events ORDER BY id').all();
      const visit = events.find(event => event.event === 'visit');
      assert.equal(visit.entry, '/?view=history');
      assert.equal(visit.source, 'ref.example');
      assert.equal(visit.network, '127.0.0.0/24');
      const edited = events.find(event => event.event === 'prices_updated');
      assert.equal(edited.account, adminUser);
      assert.equal(edited.previous_revision, 1);
      assert.equal(edited.revision, 2);
      assert.equal(JSON.stringify(events).includes(authCookie.split('=')[1]), false);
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
    assert.match(response.headers.get('content-type'), /^text\/json/);
    assert.match(await response.text(), /"compare": "So sánh giá"/);
  } finally {
    await app.close();
  }
});
