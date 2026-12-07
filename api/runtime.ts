import type { IncomingMessage, ServerResponse } from 'node:http';

import { openTursoStore } from '../backend/adapters/turso.js';
import { buildServer } from '../backend/index.js';
import {
  captureBasicHeaderMatches,
  configurationError,
  readCaptureBasicToken,
  readProductionOrigin,
  RUNTIME_ERROR,
  RUNTIME_FAILED_EVENT,
} from '../backend/runtime-config.js';

let runtime: ReturnType<typeof initialize> | undefined;

export async function triggerCaptureOnStartup(app: {
  capture(force?: boolean): Promise<
    | 'captured'
    | 'already-captured'
    | 'already-attempted'
    | 'outside-capture-window'
    | 'upstream-unavailable'
  >;
}) {
  try {
    const result = await app.capture(true);
    console.log(JSON.stringify({ event: 'price_snapshot_startup', result }));
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'price_snapshot_startup',
        result: 'failed',
        error: error instanceof Error ? error.name : 'ERROR',
      }),
    );
  }
}

async function initialize() {
  readCaptureBasicToken(process.env);

  const {
    TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN,
    GAME_TOPUP_ADMIN_USER,
    GAME_TOPUP_ADMIN_PASSWORD,
  } = process.env;

  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) {
    throw configurationError(RUNTIME_ERROR.DATABASE_CONFIGURATION_REQUIRED);
  }

  const origin = readProductionOrigin(process.env);
  const storage = await openTursoStore({
    url: TURSO_DATABASE_URL,
    authToken: TURSO_AUTH_TOKEN,
  });

  const app = await buildServer({
    storage,
    configuredOrigin: origin,
    secureCookies: true,
    vercelProxy: process.env.VERCEL === '1',
    ...(GAME_TOPUP_ADMIN_USER === undefined
      ? {}
      : { adminUser: GAME_TOPUP_ADMIN_USER }),
    ...(GAME_TOPUP_ADMIN_PASSWORD === undefined
      ? {}
      : { adminPassword: GAME_TOPUP_ADMIN_PASSWORD }),
  });

  void triggerCaptureOnStartup(app);

  return app;
}

function response(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function canCapture(req: IncomingMessage) {
  return captureBasicHeaderMatches(req.headers.authorization, process.env);
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const url =
    req.url === undefined ? null : URL.parse(req.url, 'http://localhost');

  if (!url) {
    return response(res, 400, { error: { code: 'INVALID_REQUEST_URL' } });
  }

  const routed = url.searchParams.get('__atlas_route');
  url.searchParams.delete('__atlas_route');

  if (url.pathname === '/api/runtime') {
    if (
      !routed ||
      !/^\/(?:api\/[a-z0-9/-]+|gold(?:\.[a-z]+)?|(?:gold-)?engine\.mjs|index\.html)?$/.test(
        routed,
      )
    ) {
      return response(res, 404, { error: { code: 'NOT_FOUND' } });
    }

    url.pathname = routed;
  }

  const capture = url.pathname === '/api/jobs/capture';

  if (capture && req.method !== 'POST') {
    return response(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
  }
  try {
    if (capture) {
      readCaptureBasicToken(process.env);
    }
    if (capture && !(await canCapture(req))) {
      return response(res, 401, { error: { code: 'AUTH_REQUIRED' } });
    }

    runtime ??= initialize().catch((error) => {
      runtime = undefined;
      throw error;
    });
    const app = await runtime;

    if (capture) {
      const result = await app.capture();
      const hasSnapshot =
        result === 'captured' || result === 'already-captured';

      return response(res, hasSnapshot ? 200 : 503, { result });
    }

    req.url = url.pathname + url.search;

    return await app.server.serveRequest(req, res);
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED
    ) {
      console.error(RUNTIME_FAILED_EVENT, error.code);

      return response(res, 500, {
        error: { code: RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED },
      });
    }

    const code =
      error instanceof Error &&
        'code' in error &&
        typeof error.code === 'string'
        ? error.code
        : error instanceof Error
          ? error.name
          : 'ERROR';
    console.error(RUNTIME_FAILED_EVENT, code);

    return response(res, 503, { error: { code: 'RUNTIME_UNAVAILABLE' } });
  }
}
