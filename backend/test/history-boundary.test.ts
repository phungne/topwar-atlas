import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openStore } from '../adapters/sqlite.js';
import { createPricing } from '../application/pricing.js';

test('one-week history includes the Bangkok start and now, but excludes outside snapshots', async () => {
  const store = openStore(':memory:');
  const now = Date.parse('2026-12-07T08:30:00.000Z');
  const start = Date.parse('2026-11-30T17:00:00.000Z');

  try {
    await store.seed([], new Date(start).toISOString());

    for (const time of [start - 1, start, now, now + 1]) {
      const capturedAt = new Date(time).toISOString();
      await store.addSnapshot(time, 1, capturedAt, {
        schemaVersion: 2,
        generatedAt: capturedAt,
        packages: [],
      });
    }

    const pricing = createPricing({
      store,
      clock: () => now,
      intervalMs: 86_400_000,
      estimate: async () => ({
        schemaVersion: 2,
        generatedAt: '',
        packages: [],
      }),
      validate: () => undefined,
    });
    const history = await pricing.history('1w');
    assert.ok(history);
    assert.deepEqual(
      history.snapshots.map(({ capturedAt }) => capturedAt),
      [new Date(start).toISOString(), new Date(now).toISOString()],
    );
  } finally {
    store.close();
  }
});
