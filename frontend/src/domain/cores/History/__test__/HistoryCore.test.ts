import { expect, it } from 'vitest';

import { historyCore } from '../HistoryCore';

it('keeps consecutive daily captures connected and marks a missed day', () => {
  const capturedAt = [
    '2026-12-04T20:00:00Z',
    '2026-12-05T20:45:00Z',
    '2026-12-07T20:00:00Z',
  ];
  const snapshots = capturedAt.map((time) => ({
    capturedAt: time,
    generatedAt: time,
    packages: [],
  }));

  expect(
    historyCore.buildTimeline(snapshots, 86_400_000).map((point) => {
      return point.snapshot?.capturedAt ?? null;
    }),
  ).toEqual([capturedAt[0], capturedAt[1], null, capturedAt[2]]);
});
