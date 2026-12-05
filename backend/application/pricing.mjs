const dayMs = 86_400_000;
const periods = new Map([['today', 1], ['3d', 3], ['1w', 7], ['1m', 30]]);
const bangkokOffsetMs = 7 * 3_600_000;
const maxChartSamples = 360;

export function createPricing({ store, estimate, validate, clock, intervalMs }) {
  let inFlight;
  return {
    capture() {
      if (inFlight) return inFlight;
      const slot = Math.floor(clock() / intervalMs) * intervalMs;
      inFlight = Promise.resolve().then(async () => {
        if (await store.hasSnapshot(slot)) return 'already-captured';
        const { revision, document } = await store.currentPrices();
        const data = await estimate(document);
        const hasFreshFx = data.packages.some(entry => entry.options.some(option => option.fxStatus === 'fresh'));
        if (!hasFreshFx) return 'upstream-unavailable';
        const capturedAt = new Date(clock()).toISOString();
        await store.addSnapshot(slot, revision, capturedAt, data);
        return 'captured';
      }).finally(() => { inFlight = undefined; });
      return inFlight;
    },
    latest() {
      return store.latestSnapshot();
    },
    async history(range) {
      const days = periods.get(range);
      if (!days) return undefined;
      const now = clock();
      const midnight = Math.floor((now + bangkokOffsetMs) / dayMs) * dayMs - bangkokOffsetMs;
      const start = midnight - (days - 1) * dayMs;
      const sampleMs = intervalMs * Math.max(1, Math.ceil((now - start + 1) / (intervalMs * maxChartSamples)));
      return {
        snapshots: await store.history(new Date(start).toISOString(), new Date(now).toISOString(), sampleMs),
        intervalMs: sampleMs,
      };
    },
    prices() {
      return store.currentPrices();
    },
    update(document, expectedRevision, account, sessionId) {
      validate(document);
      return store.updatePrices({
        document, expectedRevision, account, sessionId, at: new Date(clock()).toISOString(),
      });
    },
  };
}
