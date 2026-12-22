import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { TLSSocket } from 'node:tls';

import { INVALID_PRICE_FILE } from '../../public/engine.mjs';
import type { TPricing } from '../application/pricing.js';
import type {
  ITopupStore,
  TSession,
  TSnapshot,
} from '../application/pricing.types.js';
import {
  apiV2Error,
  ApiV2RequestError,
  apiV2ResponseFromLegacy,
  isV2Record,
  readApiV2Failure,
  readApiV2Request,
} from './api-v2.js';

interface IHttpHandlerOptions {
  store: ITopupStore;
  pricing: TPricing;
  clock: () => number;
  adminUser?: string | undefined;
  adminPassword?: string | undefined;
  configuredOrigin?: string | undefined;
  trustedProxy?: string | undefined;
  vercelProxy: boolean;
  secureCookies: boolean;
  distDirectory?: URL | undefined;
}

type TSend = (status: number, data: unknown, type?: string) => void;
type TErrorDetails = { field?: string };
type TApiV2Input = 'empty' | 'history' | 'login' | 'prices';
interface IApiV2Route {
  legacyMethod: 'GET' | 'POST' | 'PUT';
  legacyRoute: string;
  input: TApiV2Input;
  requiresOrigin?: boolean;
}

const API_V2_ROUTES: Readonly<Record<string, IApiV2Route>> = {
  '/api/v2/topwar-payment-estimates': {
    legacyMethod: 'GET',
    legacyRoute: '/api/topwar-payment-estimates',
    input: 'empty',
  },
  '/api/v2/history': {
    legacyMethod: 'GET',
    legacyRoute: '/api/history',
    input: 'history',
  },
  '/api/v2/session': {
    legacyMethod: 'GET',
    legacyRoute: '/api/session',
    input: 'empty',
  },
  '/api/v2/login': {
    legacyMethod: 'POST',
    legacyRoute: '/api/login',
    input: 'login',
    requiresOrigin: true,
  },
  '/api/v2/logout': {
    legacyMethod: 'POST',
    legacyRoute: '/api/logout',
    input: 'empty',
    requiresOrigin: true,
  },
  '/api/v2/admin/prices/read': {
    legacyMethod: 'GET',
    legacyRoute: '/api/admin/prices',
    input: 'empty',
    requiresOrigin: true,
  },
  '/api/v2/admin/prices/update': {
    legacyMethod: 'PUT',
    legacyRoute: '/api/admin/prices',
    input: 'prices',
    requiresOrigin: true,
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const hasErrorCode = (value: unknown, code: string): boolean =>
  isRecord(value) && value.code === code;

const bodyError = (status: number, code: string) =>
  Object.assign(new Error(code), { status, code });

const INVALID_JSON = 'INVALID_JSON';
const MAX_LOGIN_ATTEMPTS = 5;
const scrypt = (password: string, salt: Buffer, keyLength: number) =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keyLength, (error, derivedKey) => {
      if (error) {
        reject(error);
      } else {
        resolve(derivedKey);
      }
    });
  });
const SESSION_TTL_MS = 8 * 60 * 60_000;
const LOGIN_WINDOW_MS = 15 * 60_000;
const MAX_JSON_BODY_BYTES = 1_048_576;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const newToken = () => randomBytes(32).toString('hex');
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const listedViews = new Set([
  'prices',
  'history',
  'admin',
  'login',
  'estimate',
  'compare',
]);
const assetTypes: Readonly<Record<string, string>> = {
  js: 'text/javascript',
  css: 'text/css',
  json: 'text/json; charset=utf-8',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  png: 'image/png',
};

function cookieValue(req: IncomingMessage, name: string) {
  return (req.headers.cookie ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function cookie(name: string, value: string, age: number, secure: boolean) {
  return `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

function referrerHost(req: IncomingMessage) {
  try {
    const referrer = new URL(req.headers.referer ?? '');

    return ['http:', 'https:'].includes(referrer.protocol)
      ? referrer.hostname.slice(0, 253)
      : null;
  } catch {
    return null;
  }
}

function networkPrefix(address: string | undefined) {
  const raw = address?.replace(/^::ffff:/i, '');

  if (!raw) {
    return null;
  }

  if (isIP(raw) === 4) {
    return raw.split('.').slice(0, 3).join('.') + '.0/24';
  }
  if (isIP(raw) !== 6) {
    return null;
  }

  const normalized = new URL(`http://[${raw}]`).hostname.slice(1, -1);
  const [left, right] = normalized.split('::');
  const first = left ? left.split(':') : [];

  if (right !== undefined) {
    const last = right ? right.split(':') : [];
    first.push(
      ...Array.from({ length: 8 - first.length - last.length }, () => '0'),
      ...last,
    );
  }
  return first.slice(0, 3).join(':') + '::/48';
}

function requestAddress(
  req: IncomingMessage,
  trustedProxy: string | undefined,
  vercelProxy: boolean,
) {
  const direct = req.socket.remoteAddress;

  if (
    vercelProxy ||
    (trustedProxy &&
      direct?.replace(/^::ffff:/i, '') ===
        trustedProxy.replace(/^::ffff:/i, ''))
  ) {
    const forwarded = req.headers['x-forwarded-for'];

    // Accept a single verified client address from a configured edge that overwrites this header.
    if (typeof forwarded === 'string' && isIP(forwarded.trim())) {
      return forwarded.trim();
    }
  }
  return direct;
}

async function jsonBody(req: IncomingMessage): Promise<unknown> {
  if (
    req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json'
  ) {
    throw bodyError(415, 'JSON_REQUIRED');
  }

  const parts: Buffer[] = [];
  let size = 0;

  const chunks: AsyncIterable<unknown> = req.iterator({
    destroyOnReturn: false,
  });

  for await (const chunk of chunks) {
    const part = Buffer.isBuffer(chunk)
      ? chunk
      : typeof chunk === 'string'
        ? Buffer.from(chunk)
        : null;

    if (!part) {
      throw bodyError(400, INVALID_JSON);
    }

    size += part.length;

    if (size > MAX_JSON_BODY_BYTES) {
      req.resume();
      throw bodyError(413, 'PAYLOAD_TOO_LARGE');
    }

    parts.push(part);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));

    return body;
  } catch {
    throw Object.assign(new Error(INVALID_JSON), {
      status: 400,
      code: INVALID_JSON,
    });
  }
}

async function selectedSession(
  req: IncomingMessage,
  store: ITopupStore,
  clock: () => number,
) {
  const token = cookieValue(req, 'topup_auth');

  if (!token || !TOKEN_PATTERN.test(token)) {
    return undefined;
  }

  const tokenHash = digest(token);
  const session = await store.session(tokenHash, clock());

  return session && { ...session, tokenHash };
}

function visitToken(req: IncomingMessage) {
  const existing = cookieValue(req, 'topup_visit');

  return existing && TOKEN_PATTERN.test(existing) ? existing : newToken();
}

function allowedOrigin(
  req: IncomingMessage,
  configuredOrigin: string | undefined,
) {
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    return false;
  }
  if (configuredOrigin) {
    return req.headers.origin === configuredOrigin;
  }
  try {
    const origin = new URL(
      `${req.socket instanceof TLSSocket && req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`,
    );

    return (
      ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) &&
      req.headers.origin === origin.origin
    );
  } catch {
    return false;
  }
}

function compactHistory(snapshots: TSnapshot[], currency: string | null) {
  return snapshots.map(({ capturedAt, priceRevision, data }) => ({
    capturedAt,
    priceRevision,
    data: {
      ...data,
      packages: data.packages.map((entry) => ({
        ...entry,
        options: entry.options
          .filter((option) => !currency || option.currency === currency)
          .map((option) => ({ ...option, fxEvidence: null })),
      })),
    },
  }));
}

export async function createHttpHandler({
  store,
  pricing,
  clock,
  adminUser,
  adminPassword,
  configuredOrigin,
  trustedProxy,
  vercelProxy,
  secureCookies,
  distDirectory = new URL('../../frontend/dist/', import.meta.url),
}: IHttpHandlerOptions) {
  const salt = randomBytes(16);
  const storedKey =
    adminUser && adminPassword ? await scrypt(adminPassword, salt, 32) : null;
  const isoNow = () => new Date(clock()).toISOString();

  return async function handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    sendResponse: TSend,
  ) {
    const requestPath = url.pathname;
    const apiV2 = requestPath.startsWith('/api/v2/');
    const apiV2Route = apiV2 ? API_V2_ROUTES[requestPath] : undefined;
    const route = apiV2Route?.legacyRoute ?? requestPath;
    const method = apiV2Route?.legacyMethod ?? req.method;
    let apiV2Data: unknown;
    const send: TSend = apiV2
      ? (status, data, type) =>
          sendResponse(status, apiV2ResponseFromLegacy(status, data), type)
      : sendResponse;

    const fail = (
      status: number,
      code: string,
      details: TErrorDetails = {},
    ) => {
      send(status, { error: { code, ...details } });

      return true;
    };

    if (apiV2 && !apiV2Route) {
      return false;
    }
    if (apiV2Route && req.method !== 'POST') {
      return fail(405, 'METHOD_NOT_ALLOWED');
    }
    if (apiV2Route?.requiresOrigin && !allowedOrigin(req, configuredOrigin)) {
      return fail(403, 'ORIGIN_NOT_ALLOWED');
    }
    if (apiV2Route) {
      try {
        apiV2Data = await readApiV2Request(req);
      } catch (error) {
        const status = error instanceof ApiV2RequestError ? error.status : 400;

        send(status, readApiV2Failure(error));

        return true;
      }

      if (apiV2Route.input === 'empty') {
        if (!isV2Record(apiV2Data) || Object.keys(apiV2Data).length !== 0) {
          send(400, apiV2Error('INVALID_REQUEST'));

          return true;
        }
      } else if (apiV2Route.input === 'history') {
        if (
          !isV2Record(apiV2Data) ||
          (apiV2Data.range !== undefined &&
            typeof apiV2Data.range !== 'string') ||
          (apiV2Data.currency !== undefined &&
            typeof apiV2Data.currency !== 'string')
        ) {
          send(400, apiV2Error('INVALID_RANGE_OR_CURRENCY'));

          return true;
        }
      } else if (
        apiV2Route.input === 'login' &&
        (!isV2Record(apiV2Data) ||
          typeof apiV2Data.username !== 'string' ||
          typeof apiV2Data.password !== 'string')
      ) {
        send(400, apiV2Error('INVALID_REQUEST'));

        return true;
      }
    }

    const auth = () => selectedSession(req, store, clock);
    const accessEvent = (
      session: Pick<TSession, 'account'> | undefined,
      sessionId: string,
      event: string,
      entry: string,
    ) => ({
      at: isoNow(),
      sessionId,
      event,
      entry,
      account: session?.account ?? null,
      source: referrerHost(req),
      network: networkPrefix(requestAddress(req, trustedProxy, vercelProxy)),
    });
    const log = (
      session: TSession | undefined,
      sessionId: string,
      event: string,
      entry: string,
    ) => store.logAccess(accessEvent(session, sessionId, event, entry));

    if (method === 'GET' && route === '/index.html') {
      res.setHeader('Location', '/');
      send(308, {});

      return true;
    }
    if (route === '/app.mjs' || route === '/style.css') {
      fail(404, 'NOT_FOUND');

      return true;
    }

    if (
      route === '/api/topwar-payment-estimates' ||
      route === '/api/history' ||
      route === '/api/session'
    ) {
      if (method !== 'GET') {
        fail(405, 'METHOD_NOT_ALLOWED');
      } else if (route === '/api/session') {
        send(200, { authenticated: Boolean(await auth()) });
      } else if (route === '/api/history') {
        const currency = apiV2Route
          ? isV2Record(apiV2Data) && typeof apiV2Data.currency === 'string'
            ? apiV2Data.currency
            : null
          : url.searchParams.get('currency');

        if (currency && !/^[A-Z]{3}$/.test(currency)) {
          return fail(400, 'INVALID_RANGE_OR_CURRENCY');
        }

        const history = await pricing.history(
          (apiV2Route
            ? isV2Record(apiV2Data) && typeof apiV2Data.range === 'string'
              ? apiV2Data.range
              : null
            : url.searchParams.get('range')) ?? 'today',
        );

        if (!history) {
          fail(400, 'INVALID_RANGE_OR_CURRENCY');
        } else {
          send(200, {
            ...history,
            snapshots: compactHistory(history.snapshots, currency),
          });
        }
      } else {
        const snapshot = await pricing.latest();

        if (!snapshot) {
          fail(503, 'SNAPSHOT_UNAVAILABLE');
        } else {
          send(200, {
            ...snapshot.data,
            capturedAt: snapshot.capturedAt,
            priceRevision: snapshot.priceRevision,
          });
        }
      }
      return true;
    }

    if (
      route === '/api/login' ||
      route === '/api/logout' ||
      route === '/api/admin/prices'
    ) {
      const isPrices = route === '/api/admin/prices';

      if (
        !(isPrices ? method === 'GET' || method === 'PUT' : method === 'POST')
      ) {
        fail(405, 'METHOD_NOT_ALLOWED');

        return true;
      }
      if (method !== 'GET' && !allowedOrigin(req, configuredOrigin)) {
        fail(403, 'ORIGIN_NOT_ALLOWED');

        return true;
      }
      try {
        const session = await auth();
        const sessionId = session?.id ?? digest(visitToken(req));

        if (route === '/api/login') {
          if (!storedKey || !adminUser) {
            return fail(503, 'LOGIN_UNAVAILABLE');
          }

          const network =
            networkPrefix(requestAddress(req, trustedProxy, vercelProxy)) ??
            'unknown';
          const now = clock();

          if (
            (await store.loginAttempt(network, now, now + LOGIN_WINDOW_MS)) >
            MAX_LOGIN_ATTEMPTS
          ) {
            await log(undefined, sessionId, 'login_limited', route);

            return fail(429, 'TOO_MANY_ATTEMPTS');
          }

          const body = apiV2Route ? apiV2Data : await jsonBody(req);
          const password = isRecord(body) ? body.password : undefined;
          const candidate =
            typeof password === 'string' && password.length <= 1024
              ? await scrypt(password, salt, 32)
              : null;

          if (
            !candidate ||
            !timingSafeEqual(storedKey, candidate) ||
            !isRecord(body) ||
            body.username !== adminUser
          ) {
            await log(undefined, sessionId, 'login_failed', route);

            return fail(401, 'INVALID_CREDENTIALS');
          }

          const token = newToken();
          const newSessionId = newToken();
          await store.changeSession({
            ...(session ? { previousHash: session.tokenHash } : {}),
            next: {
              hash: digest(token),
              id: newSessionId,
              account: adminUser,
              expiresAt: now + SESSION_TTL_MS,
            },
            audit: accessEvent(
              { account: adminUser },
              newSessionId,
              'login_succeeded',
              route,
            ),
          });
          res.setHeader('Set-Cookie', [
            cookie('topup_auth', token, SESSION_TTL_MS / 1000, secureCookies),
            cookie(
              'topup_visit',
              newToken(),
              SESSION_TTL_MS / 1000,
              secureCookies,
            ),
          ]);
          send(200, { authenticated: true });
        } else if (route === '/api/logout') {
          if (session) {
            await store.changeSession({
              previousHash: session.tokenHash,
              audit: accessEvent(session, sessionId, 'logout', route),
            });
          }

          res.setHeader('Set-Cookie', [
            cookie('topup_auth', '', 0, secureCookies),
            cookie('topup_visit', '', 0, secureCookies),
          ]);
          send(200, { authenticated: false });
        } else if (!session) {
          fail(401, 'AUTH_REQUIRED');
        } else if (session.account !== adminUser || !storedKey) {
          fail(403, 'FORBIDDEN');
        } else if (method === 'GET') {
          const prices = await pricing.prices();

          if (!prices) {
            throw new Error('PRICE_DATA_UNAVAILABLE');
          }

          res.setHeader('ETag', `"${prices.revision}"`);
          send(200, prices.document);
        } else {
          const revision = /^"([1-9]\d*)"$/.exec(req.headers['if-match'] ?? '');

          if (!revision) {
            return fail(428, 'PRICE_REVISION_REQUIRED');
          }

          const expectedRevision = Number(revision[1]);

          if (!Number.isSafeInteger(expectedRevision)) {
            return fail(400, 'INVALID_PRICE_REVISION');
          }

          const next = await pricing.update(
            apiV2Route ? apiV2Data : await jsonBody(req),
            expectedRevision,
            session.account,
            session.id,
          );

          if (next === null) {
            return fail(409, 'PRICE_REVISION_CONFLICT');
          }

          res.setHeader('ETag', `"${next}"`);
          send(200, { revision: next });
        }
      } catch (error) {
        if (isRecord(error) && error.code === INVALID_PRICE_FILE) {
          fail(
            400,
            INVALID_PRICE_FILE,
            typeof error.field === 'string' ? { field: error.field } : {},
          );
        } else if (
          isRecord(error) &&
          typeof error.status === 'number' &&
          typeof error.code === 'string'
        ) {
          fail(error.status, error.code);
        } else {
          throw error;
        }
      }
      return true;
    }

    if (
      method === 'GET' &&
      (route === '/' || route === '/836' || route === '/gold')
    ) {
      const session = await auth();
      const token = visitToken(req);
      const sessionId = session?.id ?? digest(token);
      const view = url.searchParams.get('view');
      const entry =
        route === '/' && view && listedViews.has(view)
          ? `/?view=${view}`
          : route;
      await log(session, sessionId, 'visit', entry);

      if (cookieValue(req, 'topup_visit') !== token) {
        res.setHeader(
          'Set-Cookie',
          cookie('topup_visit', token, SESSION_TTL_MS / 1000, secureCookies),
        );
      }
      try {
        send(
          200,
          await readFile(new URL('index.html', distDirectory)),
          'text/html; charset=utf-8',
        );

        return true;
      } catch (error) {
        if (!hasErrorCode(error, 'ENOENT')) {
          throw error;
        }

        fail(503, 'FRONTEND_BUILD_REQUIRED');

        return true;
      }
    }
    if (
      method === 'GET' &&
      (/^\/assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.[a-z0-9]+$/.test(
        route,
      ) ||
        /^\/locales\/(?:vi-VN|en-US)\/translation\.json$/.test(route))
    ) {
      const extension = route.split('.').pop();

      const contentType =
        extension && Object.hasOwn(assetTypes, extension)
          ? assetTypes[extension]
          : undefined;

      if (!contentType) {
        return false;
      }
      try {
        send(
          200,
          await readFile(new URL(route.slice(1), distDirectory)),
          contentType,
        );
      } catch (error) {
        if (!hasErrorCode(error, 'ENOENT')) {
          throw error;
        }

        fail(404, 'NOT_FOUND');
      }
      return true;
    }
    return false;
  };
}
