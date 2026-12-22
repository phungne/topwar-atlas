import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  apiV2Error,
  ApiV2RequestError,
  apiV2ResponseFromLegacy,
  apiV2Success,
  isV2Record,
  readApiV2Failure,
  readApiV2Request,
} from '../backend/adapters/api-v2.js';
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

export async function triggerCaptureOnStartup(app: {
  capture(
    force?: boolean,
  ): Promise<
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

type TRuntimeApplication = Awaited<ReturnType<typeof initialize>>;
interface IRuntimeHandlerOptions {
  env?: NodeJS.ProcessEnv;
  initializeRuntime?: () => Promise<TRuntimeApplication>;
}

export function createRuntimeHandler({
  env = process.env,
  initializeRuntime = initialize,
}: IRuntimeHandlerOptions = {}) {
  let runtime: Promise<TRuntimeApplication> | undefined;

  return async function handler(req: IncomingMessage, res: ServerResponse) {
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
    const captureV2 = url.pathname === '/api/v2/jobs/capture';
    const v2 = captureV2 || url.pathname.startsWith('/api/v2/');
    const send = (status: number, body: unknown) =>
      response(res, status, v2 ? apiV2ResponseFromLegacy(status, body) : body);

    if ((capture || captureV2) && req.method !== 'POST') {
      return send(405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    }
    try {
      if (capture || captureV2) {
        readCaptureBasicToken(env);
      }
      if (
        (capture || captureV2) &&
        !captureBasicHeaderMatches(req.headers.authorization, env)
      ) {
        return send(401, { error: { code: 'AUTH_REQUIRED' } });
      }
      if (captureV2) {
        let data: unknown;

        try {
          data = await readApiV2Request(req);
        } catch (error) {
          const status =
            error instanceof ApiV2RequestError ? error.status : 400;

          return response(res, status, readApiV2Failure(error));
        }

        if (!isV2Record(data) || Object.keys(data).length !== 0) {
          return response(res, 400, apiV2Error('INVALID_REQUEST'));
        }
      }

      runtime ??= initializeRuntime().catch((error) => {
        runtime = undefined;
        throw error;
      });
      const app = await runtime;

      if (capture || captureV2) {
        const result = await app.capture();
        const hasSnapshot =
          result === 'captured' || result === 'already-captured';

        return send(
          hasSnapshot ? 200 : 503,
          captureV2
            ? hasSnapshot
              ? apiV2Success({ result })
              : apiV2Error('CAPTURE_FAILED', 'Capture did not complete.', {
                  result,
                })
            : { result },
        );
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

        if (captureV2) {
          return send(500, {
            error: {
              code: 'RUNTIME_UNAVAILABLE',
              message: 'Runtime unavailable.',
            },
          });
        }

        return send(500, {
          error: {
            code: RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED,
          },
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

      return send(503, { error: { code: 'RUNTIME_UNAVAILABLE' } });
    }
  };
}

export default createRuntimeHandler();
