import { timingSafeEqual } from 'node:crypto';

export const RUNTIME_ERROR = Object.freeze({
  DATABASE_CONFIGURATION_REQUIRED: 'DATABASE_CONFIGURATION_REQUIRED',
  HTTPS_ORIGIN_REQUIRED: 'HTTPS_ORIGIN_REQUIRED',
  CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED:
    'CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED',
});

export const RUNTIME_FAILED_EVENT = 'game_topup_runtime_failed';

const FX_ENDPOINT_ENV = Object.freeze({
  frankfurter: 'GAME_TOPUP_FX_FRANKFURTER_URL',
  openExchangeRate: 'GAME_TOPUP_FX_OPEN_EXCHANGE_RATE_URL',
  ecb: 'GAME_TOPUP_FX_ECB_URL',
});

export function readFxEndpoints(env: NodeJS.ProcessEnv) {
  const endpoints = Object.fromEntries(
    Object.entries(FX_ENDPOINT_ENV).map(([provider, name]) => {
      const value = env[name];

      if (value === undefined) {
        console.log(
          JSON.stringify({
            event: 'environment_trace',
            variable: name,
            configured: false,
          }),
        );

        return [provider, undefined];
      }

      const url = URL.parse(value);

      if (
        url?.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hash
      ) {
        throw configurationError(`INVALID_${name}`);
      }

      console.log(
        JSON.stringify({
          event: 'environment_trace',
          variable: name,
          configured: true,
          protocol: url.protocol,
          host: url.host,
        }),
      );

      return [provider, url.href];
    }),
  );

  return endpoints;
}

export function configurationError(code: string) {
  return Object.assign(new Error(code), { code });
}

export function readProductionOrigin(env: NodeJS.ProcessEnv) {
  const value =
    env.GAME_TOPUP_ORIGIN ??
    (env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined);
  const url = URL.parse(value ?? '');

  if (
    value === undefined ||
    url?.protocol !== 'https:' ||
    ![url.origin, `${url.origin}/`].includes(value)
  ) {
    throw configurationError(RUNTIME_ERROR.HTTPS_ORIGIN_REQUIRED);
  }
  return url.origin;
}

export function readCaptureBasicToken(env: NodeJS.ProcessEnv) {
  const token = env.GAME_TOPUP_CAPTURE_BASIC_TOKEN;
  console.log(
    JSON.stringify({
      event: 'environment_trace',
      variable: 'GAME_TOPUP_CAPTURE_BASIC_TOKEN',
      configured: Boolean(token?.trim()),
    }),
  );

  if (!token?.trim() || token !== token.trim()) {
    throw configurationError(
      RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED,
    );
  }
  return token;
}

export function captureBasicHeaderMatches(
  authorization: string | undefined,
  env: NodeJS.ProcessEnv,
) {
  const token = readCaptureBasicToken(env);
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/.exec(authorization ?? '');

  if (!match?.[1]) {
    return false;
  }

  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const expected = Buffer.from(`capture:${token}`, 'utf8');
  const supplied = Buffer.from(decoded, 'utf8');

  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}
