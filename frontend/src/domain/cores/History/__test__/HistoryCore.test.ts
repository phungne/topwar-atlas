import { describe, expect, it } from 'vitest';

import type {
  IPriceOption,
  IPricePackage,
  IPriceSnapshot,
} from '../../../types/Pricing/Pricing.types';
import { historyCore } from '../HistoryCore';

const makeOption = (
  currency: string,
  nativeAmount: number,
  fxStatus: IPriceOption['fxStatus'] = 'fresh',
  vndPerUnit: number | null = 1000,
): IPriceOption => ({
  currency,
  nativeAmount,
  fxStatus,
  vndPerUnit,
  fxLastUpdatedAt: null,
  fxEvidence: null,
});

const makePackage = (
  packageId: string,
  packageVnd: number,
  nativeAmount: number,
  currency = 'USD',
  fxStatus: IPriceOption['fxStatus'] = 'fresh',
  vndPerUnit: number | null = 1000,
): IPricePackage => ({
  packageId,
  packageVnd,
  options: [makeOption(currency, nativeAmount, fxStatus, vndPerUnit)],
});

const makeSnapshot = (
  capturedAt: string,
  packages: IPricePackage[],
): IPriceSnapshot => ({
  capturedAt,
  generatedAt: capturedAt,
  packages,
});

describe('HistoryCore', () => {
  it('keeps consecutive daily captures connected and marks a missed day', () => {
    const capturedAt = [
      '2026-12-04T20:00:00Z',
      '2026-12-05T20:45:00Z',
      '2026-12-07T20:00:00Z',
    ];
    const snapshots = capturedAt.map((time) => makeSnapshot(time, []));

    expect(
      historyCore.buildTimeline(snapshots, 86_400_000).map((point) => {
        return point.snapshot?.capturedAt ?? null;
      }),
    ).toEqual([capturedAt[0], capturedAt[1], null, capturedAt[2]]);
  });

  it('marks each consecutive missed capture without inventing snapshots', () => {
    const capturedAt = [
      '2026-12-04T20:00:00Z',
      '2026-12-05T20:45:00Z',
      '2026-12-08T20:00:00Z',
    ];
    const timeline = historyCore.buildTimeline(
      capturedAt.map((time) => makeSnapshot(time, [])),
      86_400_000,
    );

    expect(
      timeline.map(({ snapshot }) => snapshot?.capturedAt ?? null),
    ).toEqual([capturedAt[0], capturedAt[1], null, null, capturedAt[2]]);
    expect(timeline[2]?.date.toISOString()).toBe('2026-12-06T20:45:00.000Z');
    expect(timeline[3]?.date.toISOString()).toBe('2026-12-07T20:45:00.000Z');
  });

  it('derives latest currency-specific options from out-of-order snapshots', () => {
    const snapshots = [
      makeSnapshot('2026-12-06T20:00:00Z', [
        makePackage('alpha', 10000, 5.99),
        makePackage('beta', 20000, 4.99),
        makePackage('euro-only', 30000, 3.99, 'EUR'),
      ]),
      makeSnapshot('2026-12-05T20:00:00Z', [
        makePackage('alpha', 10000, 4.99),
        makePackage('beta', 20000, 4.99),
      ]),
    ];

    expect(historyCore.deriveFilters(snapshots, 'USD')).toEqual({
      prices: [4.99, 5.99],
      packages: [
        { packageId: 'alpha', packageVnd: 10000, nativeAmount: 5.99 },
        { packageId: 'beta', packageVnd: 20000, nativeAmount: 4.99 },
      ],
    });
  });

  it('keeps historical package identity across native price changes', () => {
    const oldSnapshot = makeSnapshot('2026-12-05T20:00:00Z', [
      makePackage('alpha', 10000, 4.99),
      makePackage('benchmark', 235000, 99),
    ]);
    const latestSnapshot = makeSnapshot('2026-12-06T20:00:00Z', [
      makePackage('alpha', 10000, 5.99),
      makePackage('benchmark', 235000, 99),
    ]);
    const filters = historyCore.deriveFilters(
      [oldSnapshot, latestSnapshot],
      'USD',
    );

    expect(filters.packages[0]?.nativeAmount).toBe(5.99);
    expect(
      historyCore.getQuote(
        { date: new Date(oldSnapshot.capturedAt), snapshot: oldSnapshot },
        'alpha',
        'USD',
      )?.nativeAmount,
    ).toBe(4.99);
    expect(
      historyCore.getQuote(
        {
          date: new Date(latestSnapshot.capturedAt),
          snapshot: latestSnapshot,
        },
        'alpha',
        'USD',
      )?.nativeAmount,
    ).toBe(5.99);
  });

  it('keeps shared native prices as distinct package options', () => {
    const filters = historyCore.deriveFilters(
      [
        makeSnapshot('2026-12-06T20:00:00Z', [
          makePackage('alpha', 10000, 4.99),
          makePackage('beta', 20000, 4.99),
        ]),
      ],
      'USD',
    );

    expect(filters.prices).toEqual([4.99]);
    expect(filters.packages.map(({ packageId }) => packageId)).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('does not substitute a benchmark package or invent unavailable FX', () => {
    const snapshot = makeSnapshot('2026-12-06T20:00:00Z', [
      makePackage('benchmark', 235000, 99),
      makePackage('unavailable', 10000, 4.99, 'USD', 'unavailable', null),
    ]);

    expect(
      historyCore.getQuote(
        { date: new Date(snapshot.capturedAt), snapshot },
        'missing-package',
        'USD',
      ),
    ).toBeNull();
    expect(
      historyCore.getQuote(
        { date: new Date(snapshot.capturedAt), snapshot },
        'unavailable',
        'USD',
      )?.estimateVnd,
    ).toBeNull();
  });

  it('applies the existing 5% estimate to the actual VND package', () => {
    const snapshot = makeSnapshot('2026-12-06T20:00:00Z', [
      makePackage('package', 10000, 10000, 'VND', 'not-required', 1),
    ]);

    expect(
      historyCore.getQuote(
        { date: new Date(snapshot.capturedAt), snapshot },
        'package',
        'VND',
      )?.estimateVnd,
    ).toBe(10500);
  });
});
