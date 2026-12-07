import assert from 'node:assert/strict';
import test from 'node:test';

import {
  captureBasicHeaderMatches,
  readCaptureBasicToken,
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

test('capture Basic token requires a nonblank deployment secret', () => {
  assert.equal(
    readCaptureBasicToken({ GAME_TOPUP_CAPTURE_BASIC_TOKEN: 'secret-token' }),
    'secret-token',
  );
  assert.throws(
    () =>
      readCaptureBasicToken({ GAME_TOPUP_CAPTURE_BASIC_TOKEN: '  secret  ' }),
    { code: RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED },
  );
  assert.throws(() => readCaptureBasicToken({}), {
    code: RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED,
  });
});

test('capture Basic authorization accepts only the configured token', () => {
  const env = { GAME_TOPUP_CAPTURE_BASIC_TOKEN: 'secret-token' };
  const valid = Buffer.from('capture:secret-token').toString('base64');

  assert.equal(captureBasicHeaderMatches(`Basic ${valid}`, env), true);
  assert.equal(captureBasicHeaderMatches(undefined, env), false);
  assert.throws(
    () => captureBasicHeaderMatches(undefined, {}),
    { code: RUNTIME_ERROR.CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED },
  );
  assert.equal(
    captureBasicHeaderMatches(
      `Basic ${Buffer.from('capture:wrong').toString('base64')}`,
      env,
    ),
    false,
  );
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
