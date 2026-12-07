import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';

import { currencies } from '../public/engine.mjs';
import { createHttpHandler } from './adapters/http.js';
import { createServer } from './adapters/legacy-http.js';
import { openStore } from './adapters/sqlite.js';
import { createPricing, nextCaptureAt } from './application/pricing.js';
import type { ITopupStore, TEstimate } from './application/pricing.types.js';
import { validatePrices } from './domain/prices.js';

const seedPath = new URL('../data/price_v2.json', import.meta.url);
const defaultDatabase = fileURLToPath(
  new URL('../data/game-topup.sqlite', import.meta.url),
);
const dayMs = 86_400_000;

function boundedInteger(value: number, min: number, max: number, name: string) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`INVALID_${name}`);
  }
  return value;
}

interface IBuildServerOptions {
  adminPassword?: string | undefined;
  adminUser?: string | undefined;
  clock?: () => number;
  configuredOrigin?: string | undefined;
  dbPath?: string | undefined;
  distDirectory?: URL;
  fetcher?: typeof fetch;
  fxEndpoints?: {
    ecb?: string;
    frankfurter?: string;
    openExchangeRate?: string;
  };
  logRetentionDays?: number;
  refreshMinutes?: number;
  secureCookies?: boolean;
  storage?: ITopupStore;
  trustedProxy?: string | undefined;
  vercelProxy?: boolean;
}

export async function buildServer({
  dbPath = defaultDatabase,
  adminUser,
  adminPassword,
  fetcher,
  clock = Date.now,
  refreshMinutes = 60,
  logRetentionDays = 30,
  configuredOrigin,
  trustedProxy,
  secureCookies = false,
  distDirectory,
  storage,
  vercelProxy = false,
  fxEndpoints,
}: IBuildServerOptions = {}) {
  const intervalMs =
    boundedInteger(refreshMinutes, 5, 1_440, 'REFRESH_MINUTES') * 60_000;
  const retentionMs =
    boundedInteger(logRetentionDays, 1, 365, 'LOG_RETENTION_DAYS') * dayMs;

  if (trustedProxy && !isIP(trustedProxy)) {
    throw new Error('INVALID_TRUSTED_PROXY');
  }
  if (Boolean(adminUser) !== Boolean(adminPassword)) {
    throw new Error('INCOMPLETE_ADMIN_CONFIGURATION');
  }
  if (
    adminPassword &&
    (adminPassword.length < 12 || adminPassword.length > 1024)
  ) {
    throw new Error('ADMIN_PASSWORD_LENGTH_MUST_BE_12_TO_1024');
  }

  const store = storage ?? openStore(dbPath);

  try {
    if (!(await store.currentPrices())) {
      const seed: unknown = JSON.parse(await readFile(seedPath, 'utf8'));
      validatePrices(seed, currencies);
      await store.seed(seed, new Date(clock()).toISOString());
    }

    let estimate: ((document?: unknown) => Promise<TEstimate>) | undefined;
    const pricing = createPricing({
      store,
      estimate: (document: unknown) => {
        if (!estimate) {
          throw new Error('ESTIMATOR_NOT_INITIALIZED');
        }
        return estimate(document);
      },
      validate: (document: unknown) => validatePrices(document, currencies),
      clock,
      intervalMs,
    });
    const handler = await createHttpHandler({
      store,
      pricing,
      clock,
      adminUser,
      adminPassword,
      configuredOrigin,
      trustedProxy,
      vercelProxy,
      secureCookies,
      distDirectory,
    });
    const server = createServer({
      clock,
      ...(fetcher === undefined ? {} : { fetcher }),
      ...(fxEndpoints === undefined ? {} : { fxEndpoints }),
      onEstimator: (value) => {
        estimate = value;
      },
      readPriceDocument: async () => (await pricing.prices())?.document,
      readFxSnapshot: async () => pricing.latest(),
      handleRequest: handler,
    });
    let pending: ReturnType<typeof pricing.capture> | undefined;

    return {
      server,
      intervalMs,
      capture(force = false) {
        if (!pending) {
          const now = clock();
          pending = Promise.resolve()
            .then(async () => {
              await store.pruneAccess(
                now,
                new Date(now - retentionMs).toISOString(),
              );
            })
            .then(() => pricing.capture(force))
            .finally(() => {
              pending = undefined;
            });
        }
        return pending;
      },
      async close() {
        await pending?.catch(() => {});

        if (server.listening) {
          await new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
          });
        }

        store.close();
      },
    };
  } catch (error) {
    store.close();
    throw error;
  }
}

export async function start() {
  const {
    HOST = '127.0.0.1',
    PORT = '3000',
    GAME_TOPUP_DB,
    GAME_TOPUP_ADMIN_USER,
    GAME_TOPUP_ADMIN_PASSWORD,
    GAME_TOPUP_REFRESH_MINUTES = '60',
    GAME_TOPUP_LOG_RETENTION_DAYS = '30',
    GAME_TOPUP_ORIGIN,
    GAME_TOPUP_TRUSTED_PROXY,
  } = process.env;
  console.log(
    JSON.stringify({
      event: 'local_environment_trace',
      variables: {
        GAME_TOPUP_DB: Boolean(GAME_TOPUP_DB),
        GAME_TOPUP_ADMIN_USER: Boolean(GAME_TOPUP_ADMIN_USER),
        GAME_TOPUP_ADMIN_PASSWORD: Boolean(GAME_TOPUP_ADMIN_PASSWORD),
        GAME_TOPUP_CAPTURE_BASIC_TOKEN: Boolean(
          process.env.GAME_TOPUP_CAPTURE_BASIC_TOKEN?.trim(),
        ),
        GAME_TOPUP_REFRESH_MINUTES: Boolean(GAME_TOPUP_REFRESH_MINUTES),
        GAME_TOPUP_LOG_RETENTION_DAYS: Boolean(
          GAME_TOPUP_LOG_RETENTION_DAYS,
        ),
        GAME_TOPUP_ORIGIN: Boolean(GAME_TOPUP_ORIGIN),
        GAME_TOPUP_TRUSTED_PROXY: Boolean(GAME_TOPUP_TRUSTED_PROXY),
      },
    }),
  );
  const port = boundedInteger(Number(PORT), 1, 65_535, 'PORT');
  const origin = GAME_TOPUP_ORIGIN ? new URL(GAME_TOPUP_ORIGIN) : undefined;

  if (origin && !['http:', 'https:'].includes(origin.protocol)) {
    throw new Error('INVALID_ORIGIN');
  }

  const configuredOrigin = origin?.origin;
  const secureCookies = configuredOrigin?.startsWith('https:') ?? false;
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(HOST);

  if (GAME_TOPUP_ADMIN_USER && !loopback && !secureCookies) {
    throw new Error('HTTPS_ORIGIN_REQUIRED_FOR_REMOTE_ADMIN');
  }

  const instance = await buildServer({
    dbPath: GAME_TOPUP_DB,
    adminUser: GAME_TOPUP_ADMIN_USER,
    adminPassword: GAME_TOPUP_ADMIN_PASSWORD,
    refreshMinutes: Number(GAME_TOPUP_REFRESH_MINUTES),
    logRetentionDays: Number(GAME_TOPUP_LOG_RETENTION_DAYS),
    configuredOrigin,
    trustedProxy: GAME_TOPUP_TRUSTED_PROXY,
    secureCookies,
  });

  try {
    instance.server.listen(port, HOST);
    await once(instance.server, 'listening');
  } catch (error) {
    await instance.close();
    throw error;
  }

  console.log(
    JSON.stringify({ event: 'game_topup_listening', host: HOST, port }),
  );
  let timer: NodeJS.Timeout | undefined;
  let closing = false;

  async function tick(force = false) {
    try {
      const result = await instance.capture(force);
      console.log(JSON.stringify({ event: 'price_snapshot_job', result }));
    } catch {
      console.error(
        JSON.stringify({ event: 'price_snapshot_job', result: 'failed' }),
      );
    } finally {
      if (!closing) {
        const now = Date.now();
        timer = setTimeout(tick, nextCaptureAt(now) - now);
      }
    }
  }

  void tick(true);

  async function stop() {
    if (closing) {
      return;
    }

    closing = true;
    clearTimeout(timer);
    await instance.close();
  }

  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
