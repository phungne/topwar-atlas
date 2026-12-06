import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createHttpHandler } from './adapters/http.mjs';
import { createServer } from './adapters/legacy-http.mjs';
import { openStore } from './adapters/sqlite.mjs';
import { createPricing, nextCaptureAt } from './application/pricing.mjs';
import { validatePrices } from './domain/prices.mjs';
import { currencies } from '../public/engine.mjs';

const seedPath = new URL('../data/price_v2.json', import.meta.url);
const defaultDatabase = fileURLToPath(new URL('../data/game-topup.sqlite', import.meta.url));
const dayMs = 86_400_000;

function boundedInteger(value, min, max, name) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`INVALID_${name}`);
  return value;
}

export async function buildServer({
  dbPath = defaultDatabase, adminUser, adminPassword, fetcher, clock = Date.now,
  refreshMinutes = 60, logRetentionDays = 30, configuredOrigin, trustedProxy, secureCookies = false,
  distDirectory, storage, vercelProxy = false, fxEndpoints,
} = {}) {
  const intervalMs = boundedInteger(refreshMinutes, 5, 1_440, 'REFRESH_MINUTES') * 60_000;
  const retentionMs = boundedInteger(logRetentionDays, 1, 365, 'LOG_RETENTION_DAYS') * dayMs;
  if (trustedProxy && !isIP(trustedProxy)) throw new Error('INVALID_TRUSTED_PROXY');
  if (Boolean(adminUser) !== Boolean(adminPassword)) throw new Error('INCOMPLETE_ADMIN_CONFIGURATION');
  if (adminPassword && (adminPassword.length < 12 || adminPassword.length > 1024)) {
    throw new Error('ADMIN_PASSWORD_LENGTH_MUST_BE_12_TO_1024');
  }
  const store = storage ?? openStore(dbPath);
  try {
    if (!(await store.currentPrices())) {
      const seed = JSON.parse(await readFile(seedPath, 'utf8'));
      validatePrices(seed, currencies);
      await store.seed(seed, new Date(clock()).toISOString());
    }
    let estimate;
    const pricing = createPricing({
      store, estimate: document => estimate(document), validate: document => validatePrices(document, currencies),
      clock, intervalMs,
    });
    const handler = await createHttpHandler({
      store, pricing, clock, adminUser, adminPassword, configuredOrigin, trustedProxy, vercelProxy, secureCookies,
      distDirectory,
    });
    const server = createServer({
      clock, fetcher, fxEndpoints, onEstimator: value => { estimate = value; },
      readPriceDocument: async () => (await pricing.prices()).document,
      readFxSnapshot: () => pricing.latest(),
      handleRequest: handler,
    });
    let pending;
    return {
      server,
      intervalMs,
      capture() {
        if (!pending) {
          const now = clock();
          pending = Promise.resolve()
            .then(() => store.pruneAccess(now, new Date(now - retentionMs).toISOString()))
            .then(() => pricing.capture()).finally(() => { pending = undefined; });
        }
        return pending;
      },
      async close() {
        await pending?.catch(() => {});
        if (server.listening) await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
        });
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
    HOST = '127.0.0.1', PORT = '3000', GAME_TOPUP_DB, GAME_TOPUP_ADMIN_USER, GAME_TOPUP_ADMIN_PASSWORD,
    GAME_TOPUP_REFRESH_MINUTES = '60', GAME_TOPUP_LOG_RETENTION_DAYS = '30', GAME_TOPUP_ORIGIN,
    GAME_TOPUP_TRUSTED_PROXY,
  } = process.env;
  const port = boundedInteger(Number(PORT), 1, 65_535, 'PORT');
  const origin = GAME_TOPUP_ORIGIN ? new URL(GAME_TOPUP_ORIGIN) : undefined;
  if (origin && !['http:', 'https:'].includes(origin.protocol)) throw new Error('INVALID_ORIGIN');
  const configuredOrigin = origin?.origin;
  const secureCookies = configuredOrigin?.startsWith('https:') ?? false;
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(HOST);
  if (GAME_TOPUP_ADMIN_USER && !loopback && !secureCookies) {
    throw new Error('HTTPS_ORIGIN_REQUIRED_FOR_REMOTE_ADMIN');
  }
  const instance = await buildServer({
    dbPath: GAME_TOPUP_DB, adminUser: GAME_TOPUP_ADMIN_USER, adminPassword: GAME_TOPUP_ADMIN_PASSWORD,
    refreshMinutes: Number(GAME_TOPUP_REFRESH_MINUTES), logRetentionDays: Number(GAME_TOPUP_LOG_RETENTION_DAYS),
    configuredOrigin, trustedProxy: GAME_TOPUP_TRUSTED_PROXY, secureCookies,
  });
  try {
    instance.server.listen(port, HOST);
    await once(instance.server, 'listening');
  } catch (error) {
    await instance.close();
    throw error;
  }
  console.log(JSON.stringify({ event: 'game_topup_listening', host: HOST, port }));
  let timer;
  let closing = false;
  async function tick() {
    try {
      const result = await instance.capture();
      console.log(JSON.stringify({ event: 'price_snapshot_job', result }));
    } catch {
      console.error(JSON.stringify({ event: 'price_snapshot_job', result: 'failed' }));
    } finally {
      if (!closing) {
        const now = Date.now();
        timer = setTimeout(tick, nextCaptureAt(now) - now);
      }
    }
  }
  void tick();
  async function stop() {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    await instance.close();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
