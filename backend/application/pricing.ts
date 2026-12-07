import {
  DAILY_FX_CADENCE_MS as dayMs,
  DAILY_FX_START_UTC_MS as captureStartUtcMs,
  DAILY_FX_WINDOW_MS as captureWindowMs,
} from '../../public/engine.mjs';
import type { ICreatePricingParams, TCaptureResult } from './pricing.types.js';

export type TPricing = ReturnType<typeof createPricing>;
const periods = new Map([
  ['today', 1],
  ['3d', 3],
  ['1w', 7],
  ['1m', 30],
]);
const bangkokOffsetMs = 7 * 3_600_000;
const maxChartSamples = 360;

const captureSlot = (now: number) =>
  Math.floor((now - captureStartUtcMs) / dayMs) * dayMs + captureStartUtcMs;

export const nextCaptureAt = (now: number) => captureSlot(now) + dayMs;

export function createPricing({
  store,
  estimate,
  validate,
  clock,
  intervalMs,
}: ICreatePricingParams) {
  let inFlight: Promise<TCaptureResult> | undefined;

  return {
    capture(force = false): Promise<TCaptureResult> {
      if (inFlight) {
        return inFlight;
      }

      const now = clock();
      const slot = captureSlot(now);

      if (!force && now - slot >= captureWindowMs) {
        return Promise.resolve('outside-capture-window');
      }

      inFlight = Promise.resolve()
        .then(async (): Promise<TCaptureResult> => {
          if (await store.hasSnapshot(slot)) {
            return 'already-captured';
          }

          const current = await store.currentPrices();

          if (!current) {
            throw new Error('PRICE_DATA_UNAVAILABLE');
          }

          const { revision, document } = current;

          if (!force && !(await store.claimCapture(slot))) {
            return 'already-attempted';
          }

          const data = await estimate(document);
          const hasFreshFx = data.packages.some((entry) =>
            entry.options.some((option) => option.fxStatus === 'fresh'),
          );

          if (!hasFreshFx) {
            return 'upstream-unavailable';
          }

          const capturedAt = new Date(clock()).toISOString();
          await store.addSnapshot(slot, revision, capturedAt, data);

          return 'captured';
        })
        .finally(() => {
          inFlight = undefined;
        });

      return inFlight;
    },
    latest() {
      return store.latestSnapshot();
    },
    async history(range: string) {
      const days = periods.get(range);

      if (!days) {
        return undefined;
      }

      const now = clock();
      const midnight =
        Math.floor((now + bangkokOffsetMs) / dayMs) * dayMs - bangkokOffsetMs;
      const start = midnight - (days - 1) * dayMs;
      const sampleMs =
        intervalMs *
        Math.max(
          1,
          Math.ceil((now - start + 1) / (intervalMs * maxChartSamples)),
        );

      return {
        snapshots: await store.history(
          new Date(start).toISOString(),
          new Date(now).toISOString(),
          sampleMs,
        ),
        intervalMs: Math.max(dayMs, sampleMs),
      };
    },
    prices() {
      return store.currentPrices();
    },
    update(
      document: unknown,
      expectedRevision: number,
      account: string,
      sessionId: string,
    ) {
      validate(document);

      return store.updatePrices({
        document,
        expectedRevision,
        account,
        sessionId,
        at: new Date(clock()).toISOString(),
      });
    },
  };
}
