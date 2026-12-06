import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readCaptureTrust,
  readFxEndpoints,
  readProductionOrigin,
  RUNTIME_ERROR,
} from '../runtime-config.js';

test('production origin comes from explicit or platform configuration', () => {
  assert.equal(
    readProductionOrigin({ GAME_TOPUP_ORIGIN: 'https://app.example/' }),
    'https://app.example',
  );
  assert.equal(
    readProductionOrigin({ VERCEL_PROJECT_PRODUCTION_URL: 'app.example' }),
    'https://app.example',
  );

  for (const value of [
    undefined,
    '',
    'http://app.example',
    'https://user@app.example',
    'https://app.example/path',
  ]) {
    assert.throws(() => readProductionOrigin({ GAME_TOPUP_ORIGIN: value }), {
      code: RUNTIME_ERROR.HTTPS_ORIGIN_REQUIRED,
    });
  }
});

test('capture trust requires an HTTPS issuer and all exact deployment claims', () => {
  const env = {
    GAME_TOPUP_OIDC_ISSUER: 'https://issuer.example',
    GAME_TOPUP_OIDC_REPOSITORY_ID: '123',
    GAME_TOPUP_OIDC_REPOSITORY: 'owner/repo',
    GAME_TOPUP_OIDC_REF: 'refs/heads/main',
    GAME_TOPUP_OIDC_WORKFLOW_REF:
      'owner/repo/.github/workflows/capture.yml@refs/heads/main',
    GAME_TOPUP_OIDC_EVENT: 'schedule',
  };
  assert.equal(
    readCaptureTrust(env).jwksUrl.href,
    'https://issuer.example/.well-known/jwks',
  );
  assert.equal(readCaptureTrust(env).claims.repository_id, '123');

  for (const name of Object.keys(env)) {
    assert.throws(() => readCaptureTrust({ ...env, [name]: '' }), {
      code: RUNTIME_ERROR.OIDC_CONFIGURATION_REQUIRED,
    });
  }
});

test('FX endpoints are supplied by env and reject unsafe URL forms', () => {
  assert.equal(readFxEndpoints({}).frankfurter, undefined);
  assert.equal(
    readFxEndpoints({
      GAME_TOPUP_FX_FRANKFURTER_URL: 'https://fx.example/rates',
    }).frankfurter,
    'https://fx.example/rates',
  );
  assert.throws(
    () =>
      readFxEndpoints({
        GAME_TOPUP_FX_FRANKFURTER_URL: 'https://user:secret@fx.example',
      }),
    { code: 'INVALID_GAME_TOPUP_FX_FRANKFURTER_URL' },
  );
});
