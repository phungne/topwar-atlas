import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { test } from 'node:test';

import { createRuntimeHandler } from '../../api/runtime.js';
import { currencies } from '../../public/engine.mjs';
import { FX_ENDPOINTS } from '../../test/fixtures/fx-endpoints.js';
import type { IApiV2Response } from '../adapters/api-v2.types.js';
import { validatePrices } from '../domain/prices.js';
import { buildServer } from '../index.js';

const ADMIN_USER = 'operator';
const ADMIN_PASSWORD = 'fixture-only-long-password';
const CAPTURE_TOKEN = 'fixture-capture-token';
const priceSource: unknown = JSON.parse(
  await readFile(new URL('../../data/price_v2.json', import.meta.url), 'utf8'),
);
const normalizedPrices = validatePrices(priceSource, currencies);
const frankfurter = currencies
  .filter((currency) => currency !== 'EUR')
  .map((quote) => ({
    base: 'EUR',
    quote,
    rate: quote === 'VND' ? 27000 : 1,
  }));
const errorFields = [
  'errorCode',
  'errorMessage',
  'error3rdParty',
  'error3rdMsg',
] as const;
type TInitializeRuntime = () => Promise<
  Awaited<ReturnType<typeof buildServer>>
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function envelope(data: unknown): IApiV2Response {
  return {
    data,
    errorCode: null,
    errorMessage: null,
    error3rdParty: null,
    error3rdMsg: null,
  };
}

async function readEnvelope(response: Response) {
  const body: unknown = await response.json();

  assert.ok(isRecord(body));
  assert.ok(Object.hasOwn(body, 'data'));

  for (const field of errorFields) {
    assert.ok(Object.hasOwn(body, field));
    assert.ok(body[field] === null || typeof body[field] === 'string');
  }

  return body;
}

async function readV2Data(response: Response) {
  const body = await readEnvelope(response);

  assert.equal(body.errorCode, null);
  assert.equal(body.errorMessage, null);
  assert.equal(body.error3rdParty, null);
  assert.equal(body.error3rdMsg, null);

  return body.data;
}

async function assertV2Error(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = await readEnvelope(response);

  assert.equal(body.errorCode, code);

  return body;
}

function changedDocument(usdRate: number) {
  return Array.from(normalizedPrices, ([denomination, rate]) => ({
    package: denomination,
    rate: {
      ...Object.fromEntries(rate),
      USD: usdRate,
    },
  }));
}

async function fixture(
  options: {
    clock?: () => number;
    fetcher?: typeof fetch;
    secureCookies?: boolean;
  } = {},
) {
  const app = await buildServer({
    dbPath: ':memory:',
    fxEndpoints: FX_ENDPOINTS,
    clock: options.clock ?? (() => Date.parse('2026-12-04T20:00:00Z')),
    fetcher: options.fetcher ?? (async () => Response.json(frankfurter)),
    adminUser: ADMIN_USER,
    adminPassword: ADMIN_PASSWORD,
    ...(options.secureCookies === undefined
      ? {}
      : { secureCookies: options.secureCookies }),
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    app,
    origin,
    request: (path: string, init?: RequestInit) => fetch(origin + path, init),
    requestV2: (path: string, data: unknown, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);

      headers.set('Content-Type', 'application/json');

      return fetch(origin + path, {
        ...init,
        method: 'POST',
        headers,
        body: JSON.stringify(envelope(data)),
      });
    },
  };
}

test('v2 reads preserve legacy values and the legacy routes remain available', async () => {
  const app = await fixture();

  try {
    assert.equal(await app.app.capture(true), 'captured');

    const cases = [
      ['/api/topwar-payment-estimates', '/api/v2/topwar-payment-estimates', {}],
      [
        '/api/history?range=1w&currency=USD',
        '/api/v2/history',
        {
          range: '1w',
          currency: 'USD',
        },
      ],
      ['/api/session', '/api/v2/session', {}],
      ['/api/gold-prices', '/api/v2/gold-prices', {}],
      ['/api/rates?base=USD', '/api/v2/rates', { base: 'USD' }],
      [
        '/api/topwar-cheapest-daily?date=2026-12-05',
        '/api/v2/topwar-cheapest-daily',
        { date: '2026-12-05' },
      ],
    ] as const;

    for (const [legacyPath, v2Path, data] of cases) {
      const legacy = await app.request(legacyPath);
      const v2 = await app.requestV2(v2Path, data);

      assert.equal(legacy.status, 200, legacyPath);
      assert.equal(v2.status, legacy.status, v2Path);
      assert.deepEqual(await readV2Data(v2), await legacy.json(), v2Path);
    }

    const legacyEstimates = await app.request('/api/topwar-payment-estimates');

    assert.equal(legacyEstimates.status, 200);
    assert.ok(isRecord(await legacyEstimates.json()));
  } finally {
    await app.app.close();
  }
});

test('v2 rates retain unavailable snapshot details in the error envelope', async () => {
  const app = await fixture();

  try {
    const response = await app.requestV2('/api/v2/rates', { base: 'USD' });
    const body = await assertV2Error(response, 503, 'RATES_UNAVAILABLE');

    assert.deepEqual(body.data, {
      base: 'USD',
      rates: { USD: { rate: 1, date: null } },
      source: 'daily-snapshot',
      fetchedAt: null,
      status: 'unavailable',
    });
  } finally {
    await app.app.close();
  }
});

test('v2 envelopes reject malformed, oversized, and unsupported request bodies', async () => {
  const app = await fixture();

  try {
    const invalidEnvelopes = [
      'null',
      '[]',
      '1',
      '{}',
      JSON.stringify({
        data: {},
        errorCode: null,
        errorMessage: null,
        error3rdParty: null,
      }),
      JSON.stringify({
        ...envelope({}),
        error3rdMsg: 42,
      }),
    ];

    for (const body of invalidEnvelopes) {
      const response = await app.request('/api/v2/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      await assertV2Error(response, 400, 'INVALID_ENVELOPE');
    }

    const invalidJson = await app.request('/api/v2/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    await assertV2Error(invalidJson, 400, 'INVALID_JSON');

    const contentType = await app.request('/api/v2/session', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
    });

    await assertV2Error(contentType, 415, 'JSON_REQUIRED');

    const oversized = await app.request('/api/v2/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...envelope({}),
        padding: 'x'.repeat(1_048_600),
      }),
    });

    await assertV2Error(oversized, 413, 'PAYLOAD_TOO_LARGE');

    const ignoredClientErrors = await app.request('/api/v2/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...envelope({}),
        errorCode: 'UNTRUSTED',
        errorMessage: 'do not reflect',
      }),
    });

    assert.equal(ignoredClientErrors.status, 200);
    assert.deepEqual(await readV2Data(ignoredClientErrors), {
      authenticated: false,
    });

    const wrongOperationData = await app.requestV2('/api/v2/session', {
      unused: true,
    });

    await assertV2Error(wrongOperationData, 400, 'INVALID_REQUEST');

    const oldMethod = await app.request('/api/v2/history?range=1w', {
      method: 'GET',
    });

    await assertV2Error(oldMethod, 405, 'METHOD_NOT_ALLOWED');
  } finally {
    await app.app.close();
  }
});

test('v2 auth and admin operations preserve origin, cookies, ETags, and mixed-version concurrency', async () => {
  const now = { value: Date.parse('2026-12-04T20:00:00Z') };
  const app = await fixture({
    clock: () => now.value,
    secureCookies: true,
  });

  try {
    const loginData = { username: ADMIN_USER, password: ADMIN_PASSWORD };
    const crossSite = await app.requestV2('/api/v2/login', loginData, {
      headers: {
        Origin: app.origin,
        'Sec-Fetch-Site': 'cross-site',
      },
    });

    await assertV2Error(crossSite, 403, 'ORIGIN_NOT_ALLOWED');

    const invalidSession = await app.requestV2('/api/v2/session', {});

    assert.deepEqual(await readV2Data(invalidSession), {
      authenticated: false,
    });

    const login = await app.requestV2('/api/v2/login', loginData, {
      headers: { Origin: app.origin },
    });

    assert.equal(login.status, 200);
    assert.deepEqual(await readV2Data(login), { authenticated: true });
    const authCookie = login.headers
      .getSetCookie()
      .find((value) => value.startsWith('topup_auth='));

    assert.ok(authCookie);
    assert.match(authCookie, /HttpOnly/);
    assert.match(authCookie, /SameSite=Strict/);
    assert.match(authCookie, /Secure/);
    const cookieHeader = authCookie.split(';')[0];
    assert.ok(cookieHeader);
    const authorizedHeaders = {
      Origin: app.origin,
      Cookie: cookieHeader,
    };

    const missingOrigin = await app.requestV2(
      '/api/v2/admin/prices/read',
      {},
      { headers: { Cookie: cookieHeader } },
    );

    await assertV2Error(missingOrigin, 403, 'ORIGIN_NOT_ALLOWED');

    const read = await app.requestV2(
      '/api/v2/admin/prices/read',
      {},
      { headers: authorizedHeaders },
    );

    assert.equal(read.status, 200);
    assert.equal(read.headers.get('ETag'), '"1"');
    assert.deepEqual(await readV2Data(read), priceSource);

    const invalidWrite = await app.request('/api/v2/admin/prices/update', {
      method: 'POST',
      headers: {
        ...authorizedHeaders,
        'Content-Type': 'application/json',
        'If-Match': '"1"',
      },
      body: JSON.stringify({
        data: changedDocument(2.2),
        errorCode: null,
        errorMessage: null,
        error3rdParty: null,
      }),
    });

    await assertV2Error(invalidWrite, 400, 'INVALID_ENVELOPE');

    const oversizedWrite = await app.request('/api/v2/admin/prices/update', {
      method: 'POST',
      headers: {
        ...authorizedHeaders,
        'Content-Type': 'application/json',
        'If-Match': '"1"',
      },
      body: JSON.stringify({
        ...envelope(changedDocument(2.2)),
        padding: 'x'.repeat(1_048_600),
      }),
    });

    await assertV2Error(oversizedWrite, 413, 'PAYLOAD_TOO_LARGE');

    const unchanged = await app.requestV2(
      '/api/v2/admin/prices/read',
      {},
      { headers: authorizedHeaders },
    );

    assert.equal(unchanged.headers.get('ETag'), '"1"');
    assert.deepEqual(await readV2Data(unchanged), priceSource);

    const missingRevision = await app.requestV2(
      '/api/v2/admin/prices/update',
      changedDocument(2.2),
      { headers: authorizedHeaders },
    );

    await assertV2Error(missingRevision, 428, 'PRICE_REVISION_REQUIRED');

    const staleRevision = await app.requestV2(
      '/api/v2/admin/prices/update',
      changedDocument(2.2),
      { headers: { ...authorizedHeaders, 'If-Match': '"9"' } },
    );

    await assertV2Error(staleRevision, 409, 'PRICE_REVISION_CONFLICT');

    const v1Update = app.request('/api/admin/prices', {
      method: 'PUT',
      headers: {
        ...authorizedHeaders,
        'Content-Type': 'application/json',
        'If-Match': '"1"',
      },
      body: JSON.stringify(changedDocument(2.31)),
    });
    const v2Update = app.requestV2(
      '/api/v2/admin/prices/update',
      changedDocument(2.32),
      { headers: { ...authorizedHeaders, 'If-Match': '"1"' } },
    );
    const [legacyUpdate, newUpdate] = await Promise.all([v1Update, v2Update]);

    assert.deepEqual(
      [legacyUpdate.status, newUpdate.status].sort(),
      [200, 409],
    );

    const current = await app.requestV2(
      '/api/v2/admin/prices/read',
      {},
      { headers: authorizedHeaders },
    );

    assert.equal(current.headers.get('ETag'), '"2"');
    const expectedCurrent =
      legacyUpdate.status === 200
        ? changedDocument(2.31)
        : changedDocument(2.32);

    assert.deepEqual(await readV2Data(current), expectedCurrent);

    const deniedLogout = await app.requestV2(
      '/api/v2/logout',
      {},
      {
        headers: { Cookie: cookieHeader, Origin: 'https://other.example' },
      },
    );

    await assertV2Error(deniedLogout, 403, 'ORIGIN_NOT_ALLOWED');

    const logout = await app.requestV2(
      '/api/v2/logout',
      {},
      {
        headers: authorizedHeaders,
      },
    );

    assert.deepEqual(await readV2Data(logout), { authenticated: false });
    assert.ok(
      logout.headers.getSetCookie().some((value) => /Max-Age=0/.test(value)),
    );

    const afterLogout = await app.requestV2(
      '/api/v2/session',
      {},
      { headers: { Cookie: cookieHeader } },
    );

    assert.deepEqual(await readV2Data(afterLogout), {
      authenticated: false,
    });

    const secondLogin = await app.requestV2('/api/v2/login', loginData, {
      headers: { Origin: app.origin },
    });
    const secondCookie = secondLogin.headers
      .getSetCookie()
      .find((value) => value.startsWith('topup_auth='));

    assert.ok(secondCookie);
    const secondCookieHeader = secondCookie.split(';')[0];

    assert.ok(secondCookieHeader);
    now.value += 9 * 60 * 60_000;

    const expired = await app.requestV2(
      '/api/v2/session',
      {},
      { headers: { Cookie: secondCookieHeader } },
    );

    assert.deepEqual(await readV2Data(expired), {
      authenticated: false,
    });
  } finally {
    await app.app.close();
  }
});

test('v1 and v2 login attempts share the limiter and its expiry window', async () => {
  const now = { value: Date.parse('2026-12-04T20:00:00Z') };
  const app = await fixture({ clock: () => now.value });

  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const response =
        attempt % 2 === 0
          ? await app.request('/api/login', {
              method: 'POST',
              headers: {
                Origin: app.origin,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                username: ADMIN_USER,
                password: 'wrong-password',
              }),
            })
          : await app.requestV2(
              '/api/v2/login',
              { username: ADMIN_USER, password: 'wrong-password' },
              { headers: { Origin: app.origin } },
            );

      assert.equal(response.status, 401);
    }

    const limited = await app.requestV2(
      '/api/v2/login',
      { username: ADMIN_USER, password: ADMIN_PASSWORD },
      { headers: { Origin: app.origin } },
    );

    await assertV2Error(limited, 429, 'TOO_MANY_ATTEMPTS');

    now.value += 15 * 60_000 + 1;
    const recovered = await app.requestV2(
      '/api/v2/login',
      { username: ADMIN_USER, password: ADMIN_PASSWORD },
      { headers: { Origin: app.origin } },
    );

    assert.equal(recovered.status, 200);
    assert.deepEqual(await readV2Data(recovered), { authenticated: true });
  } finally {
    await app.app.close();
  }
});

async function runtimeFixture(
  token: string | undefined,
  initializeRuntime: TInitializeRuntime,
) {
  const env =
    token === undefined ? {} : { GAME_TOPUP_CAPTURE_BASIC_TOKEN: token };
  const handler = createRuntimeHandler({ env, initializeRuntime });
  const server = createHttpServer(handler);

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    origin,
    request: (path: string, init?: RequestInit) => fetch(origin + path, init),
    requestV2: (path: string, data: unknown, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);

      headers.set('Content-Type', 'application/json');

      return fetch(origin + path, {
        ...init,
        method: 'POST',
        headers,
        body: JSON.stringify(envelope(data)),
      });
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

test('runtime v2 capture authenticates, validates, deduplicates, and preserves the legacy route', async () => {
  let upstreamCalls = 0;
  const app = await fixture({
    fetcher: async () => {
      upstreamCalls++;

      return Response.json(frankfurter);
    },
  });
  let initializations = 0;
  const runtime = await runtimeFixture(CAPTURE_TOKEN, async () => {
    initializations++;

    return app.app;
  });
  const authorization = `Basic ${Buffer.from(
    `capture:${CAPTURE_TOKEN}`,
  ).toString('base64')}`;

  try {
    const denied = await runtime.requestV2(
      '/api/v2/jobs/capture',
      {},
      {
        headers: { Authorization: 'Basic wrong' },
      },
    );

    await assertV2Error(denied, 401, 'AUTH_REQUIRED');
    assert.equal(initializations, 0);

    const malformed = await runtime.request('/api/v2/jobs/capture', {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...envelope({}), errorMessage: 12 }),
    });

    await assertV2Error(malformed, 400, 'INVALID_ENVELOPE');
    assert.equal(initializations, 0);

    const invalidData = await runtime.requestV2(
      '/api/v2/jobs/capture',
      { unexpected: true },
      { headers: { Authorization: authorization } },
    );

    await assertV2Error(invalidData, 400, 'INVALID_REQUEST');
    assert.equal(initializations, 0);

    const wrongMethod = await runtime.request('/api/v2/jobs/capture', {
      method: 'GET',
      headers: { Authorization: authorization },
    });

    await assertV2Error(wrongMethod, 405, 'METHOD_NOT_ALLOWED');
    assert.equal(initializations, 0);

    const [first, duplicate] = await Promise.all([
      runtime.requestV2(
        '/api/v2/jobs/capture',
        {},
        {
          headers: { Authorization: authorization },
        },
      ),
      runtime.requestV2(
        '/api/runtime?__atlas_route=%2Fapi%2Fv2%2Fjobs%2Fcapture',
        {},
        { headers: { Authorization: authorization } },
      ),
    ]);

    assert.equal(first.status, 200);
    assert.equal(duplicate.status, 200);
    const concurrentResults = [
      await readV2Data(first),
      await readV2Data(duplicate),
    ];

    assert.ok(
      concurrentResults.every(
        (value) =>
          isRecord(value) &&
          ['captured', 'already-captured'].includes(String(value.result)),
      ),
    );
    assert.ok(
      concurrentResults.some(
        (value) => isRecord(value) && value.result === 'captured',
      ),
    );
    assert.equal(initializations, 1);
    assert.equal(upstreamCalls, 1);

    const second = await runtime.requestV2(
      '/api/v2/jobs/capture',
      {},
      {
        headers: { Authorization: authorization },
      },
    );

    assert.deepEqual(await readV2Data(second), {
      result: 'already-captured',
    });

    const legacy = await runtime.request('/api/jobs/capture', {
      method: 'POST',
      headers: { Authorization: authorization },
    });

    assert.equal(legacy.status, 200);
    assert.deepEqual(await legacy.json(), { result: 'already-captured' });
  } finally {
    await runtime.close();
    await app.app.close();
  }
});

test('runtime returns safe v2 envelopes for unavailable configuration, initialization, and capture', async () => {
  const missingConfiguration = await runtimeFixture(undefined, async () => {
    throw new Error('must not initialize');
  });

  try {
    const response = await missingConfiguration.requestV2(
      '/api/v2/jobs/capture',
      {},
      {
        headers: {
          Authorization: `Basic ${Buffer.from(
            `capture:${CAPTURE_TOKEN}`,
          ).toString('base64')}`,
        },
      },
    );

    await assertV2Error(response, 500, 'RUNTIME_UNAVAILABLE');
  } finally {
    await missingConfiguration.close();
  }

  const token = CAPTURE_TOKEN;
  const authorization = `Basic ${Buffer.from(`capture:${token}`).toString('base64')}`;
  const initializationFailure = await runtimeFixture(token, async () => {
    throw new Error('database connection and secret must not escape');
  });

  try {
    const response = await initializationFailure.requestV2(
      '/api/v2/jobs/capture',
      {},
      { headers: { Authorization: authorization } },
    );

    assert.equal(response.status, 503);
    const body = await readEnvelope(response);

    assert.equal(body.errorCode, 'RUNTIME_UNAVAILABLE');
    assert.equal(JSON.stringify(body).includes('database connection'), false);
  } finally {
    await initializationFailure.close();
  }

  const offline = await fixture({
    fetcher: async () => {
      throw new Error('upstream private detail');
    },
  });
  const captureFailure = await runtimeFixture(token, async () => offline.app);

  try {
    const response = await captureFailure.requestV2(
      '/api/v2/jobs/capture',
      {},
      { headers: { Authorization: authorization } },
    );

    assert.equal(response.status, 503);
    const body = await readEnvelope(response);

    assert.equal(body.errorCode, 'CAPTURE_FAILED');
    assert.deepEqual(body.data, { result: 'upstream-unavailable' });
    assert.equal(
      JSON.stringify(body).includes('upstream private detail'),
      false,
    );

    const retry = await captureFailure.requestV2(
      '/api/v2/jobs/capture',
      {},
      { headers: { Authorization: authorization } },
    );
    const retryBody = await assertV2Error(retry, 503, 'CAPTURE_FAILED');

    assert.deepEqual(retryBody.data, { result: 'already-attempted' });
  } finally {
    await captureFailure.close();
    await offline.app.close();
  }

  const outsideWindow = await fixture({
    clock: () => Date.parse('2026-12-04T19:00:00Z'),
  });
  const windowHandler = await runtimeFixture(
    token,
    async () => outsideWindow.app,
  );

  try {
    const response = await windowHandler.requestV2(
      '/api/v2/jobs/capture',
      {},
      { headers: { Authorization: authorization } },
    );

    assert.equal(response.status, 503);
    const body = await readEnvelope(response);

    assert.equal(body.errorCode, 'CAPTURE_FAILED');
    assert.deepEqual(body.data, { result: 'outside-capture-window' });
  } finally {
    await windowHandler.close();
    await outsideWindow.app.close();
  }
});
