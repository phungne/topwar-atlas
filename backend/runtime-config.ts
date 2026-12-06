export const RUNTIME_ERROR = Object.freeze({
  DATABASE_CONFIGURATION_REQUIRED: 'DATABASE_CONFIGURATION_REQUIRED',
  HTTPS_ORIGIN_REQUIRED: 'HTTPS_ORIGIN_REQUIRED',
  OIDC_CONFIGURATION_REQUIRED: 'OIDC_CONFIGURATION_REQUIRED',
});

export const RUNTIME_FAILED_EVENT = 'game_topup_runtime_failed';

const FX_ENDPOINT_ENV = Object.freeze({
  frankfurter: 'GAME_TOPUP_FX_FRANKFURTER_URL',
  openExchangeRate: 'GAME_TOPUP_FX_OPEN_EXCHANGE_RATE_URL',
  ecb: 'GAME_TOPUP_FX_ECB_URL',
});

export function readFxEndpoints(env: NodeJS.ProcessEnv) {
  return Object.fromEntries(
    Object.entries(FX_ENDPOINT_ENV).map(([provider, name]) => {
      const value = env[name];

      if (value === undefined) {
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
      return [provider, url.href];
    }),
  );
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

export function readCaptureTrust(env: NodeJS.ProcessEnv) {
  const issuer = env.GAME_TOPUP_OIDC_ISSUER;
  const issuerUrl = URL.parse(issuer ?? '');
  // Parse event_name as comma-separated list to support both 'schedule' and 'workflow_dispatch'
  const allowedEvents = (env.GAME_TOPUP_OIDC_EVENT || '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);

  // Required configuration values
  const requiredValues = {
    repository_id: env.GAME_TOPUP_OIDC_REPOSITORY_ID,
    repository: env.GAME_TOPUP_OIDC_REPOSITORY,
    ref: env.GAME_TOPUP_OIDC_REF,
    workflow_ref: env.GAME_TOPUP_OIDC_WORKFLOW_REF,
  };

  // Validate all required fields
  if (
    issuerUrl?.protocol !== 'https:' ||
    issuer !== issuerUrl.origin ||
    Object.values(requiredValues).some(
      (value) => !value?.trim() || value !== value.trim(),
    ) ||
    !allowedEvents.length
  ) {
    throw configurationError(RUNTIME_ERROR.OIDC_CONFIGURATION_REQUIRED);
  }

  return {
    issuer,
    claims: requiredValues,
    allowedEvents,
    jwksUrl: new URL('/.well-known/jwks', issuerUrl),
  };
}
