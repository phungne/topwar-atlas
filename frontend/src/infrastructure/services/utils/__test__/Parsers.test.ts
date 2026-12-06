import { describe, expect, it } from 'vitest';

import { pricingCore } from '../../../../domain/cores/Pricing/PricingCore';
import { RequestError } from '../../../../domain/types/Request/Request';
import {
  parseCatalog,
  parseCatalogUpdate,
  parseHistory,
  parseSession,
  parseSessionChange,
  parseSnapshot,
} from '../Parsers/Parsers';

const timestamp = '2026-12-01T00:00:00Z';
const evidence = {
  selectedProvider: 'Frankfurter',
  providers: [
    {
      provider: 'Frankfurter',
      status: 'usable',
      attemptedAt: timestamp,
      completedAt: timestamp,
      vndPerUnit: 26000,
    },
    {
      provider: 'Open ER',
      status: 'not-requested',
      attemptedAt: null,
      completedAt: null,
      vndPerUnit: null,
    },
  ],
  lastUsable: null,
};
const options = pricingCore.currencies.map((currency) => ({
  currency,
  nativeAmount: currency === 'VND' ? 235000 : 10,
  fxStatus: currency === 'VND' ? 'not-required' : 'fresh',
  vndPerUnit: currency === 'VND' ? 1 : 26000,
  fxLastUpdatedAt: currency === 'VND' ? null : timestamp,
  fxEvidence: currency === 'VND' ? null : evidence,
}));
const snapshot = {
  schemaVersion: 2,
  generatedAt: timestamp,
  capturedAt: '2026-12-01T00:01:00Z',
  packages: [{ packageId: 'package-235000-vnd', packageVnd: 235000, options }],
};

const packageOf = (data: typeof snapshot) => {
  const pack = data.packages[0];

  if (!pack) {
    throw new Error('fixture package missing');
  }

  return pack;
};

describe('service parsers', () => {
  it.each([null, undefined, {}])(
    'rejects absent or incomplete read payloads (%j)',
    (payload) => {
      expect(() => parseSnapshot(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
      expect(() => parseHistory(payload, 'USD')).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
      expect(() => parseCatalog(payload, '"revision-1"')).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
      expect(() => parseSession(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
    },
  );

  it.each([null, undefined])(
    'treats an absent history interval as optional (%j)',
    (intervalMs) => {
      expect(parseHistory({ snapshots: [], intervalMs }, 'USD')).toEqual({
        snapshots: [],
      });
    },
  );

  it('validates required fields on successful mutation responses', () => {
    expect(() =>
      parseSessionChange({ authenticated: true }, true),
    ).not.toThrow();
    expect(() =>
      parseSessionChange({ authenticated: false }, false),
    ).not.toThrow();
    expect(() => parseCatalogUpdate({ revision: 1 })).not.toThrow();

    for (const payload of [
      null,
      undefined,
      {},
      { authenticated: null, revision: null },
    ]) {
      expect(() => parseSessionChange(payload, true)).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
      expect(() => parseCatalogUpdate(payload)).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' }),
      );
    }

    expect(() => parseSessionChange({ authenticated: false }, true)).toThrow(
      RequestError,
    );
  });
  it('normalizes a complete valid snapshot and captured timestamp', () => {
    expect(parseSnapshot(snapshot)).toMatchObject({
      generatedAt: snapshot.generatedAt,
      capturedAt: snapshot.capturedAt,
      packages: [{ packageId: 'package-235000-vnd', packageVnd: 235000 }],
    });
  });

  it.each([
    [
      'missing currency',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          { ...packageOf(data), options: packageOf(data).options.slice(1) },
        ],
      }),
    ],
    [
      'duplicate currency',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          {
            ...packageOf(data),
            options: [
              ...packageOf(data).options.slice(1),
              packageOf(data).options[1],
            ],
          },
        ],
      }),
    ],
    [
      'unknown currency',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          {
            ...packageOf(data),
            options: packageOf(data).options.map((item, index) =>
              index === 1 ? { ...item, currency: 'ZZZ' } : item,
            ),
          },
        ],
      }),
    ],
    [
      'empty package id',
      (data: typeof snapshot) => ({
        ...data,
        packages: [{ ...packageOf(data), packageId: '' }],
      }),
    ],
    [
      'duplicate package id',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          ...data.packages,
          { ...packageOf(data), packageVnd: 529000 },
        ],
      }),
    ],
    [
      'invalid VND amount',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          {
            ...packageOf(data),
            options: packageOf(data).options.map((item) =>
              item.currency === 'VND' ? { ...item, nativeAmount: 1 } : item,
            ),
          },
        ],
      }),
    ],
    [
      'invalid VND rate',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          {
            ...packageOf(data),
            options: packageOf(data).options.map((item) =>
              item.currency === 'VND' ? { ...item, vndPerUnit: 2 } : item,
            ),
          },
        ],
      }),
    ],
    [
      'invalid evidence',
      (data: typeof snapshot) => ({
        ...data,
        packages: [
          {
            ...packageOf(data),
            options: packageOf(data).options.map((item) =>
              item.currency === 'USD'
                ? { ...item, fxEvidence: { ...evidence, providers: [] } }
                : item,
            ),
          },
        ],
      }),
    ],
  ])('rejects %s', (_name, mutate) => {
    expect(() => parseSnapshot(mutate(snapshot))).toThrow(RequestError);
  });

  it('rejects an invalid captured timestamp', () => {
    expect(() => parseSnapshot(snapshot, 'not-a-time')).toThrow(RequestError);
  });

  it('requires exactly one requested-currency history option per package', () => {
    const compact = {
      schemaVersion: 2,
      generatedAt: timestamp,
      packages: [
        {
          packageId: 'package-235000-vnd',
          packageVnd: 235000,
          options: [
            {
              ...options.find((option) => option.currency === 'USD'),
              fxEvidence: null,
            },
          ],
        },
      ],
    };
    expect(
      parseHistory(
        { snapshots: [{ capturedAt: snapshot.capturedAt, data: compact }] },
        'USD',
      ).snapshots,
    ).toHaveLength(1);
    expect(() =>
      parseHistory(
        {
          snapshots: [
            {
              capturedAt: snapshot.capturedAt,
              data: {
                ...compact,
                packages: [{ ...compact.packages[0], options: [] }],
              },
            },
          ],
        },
        'USD',
      ),
    ).toThrow(RequestError);
  });

  it('requires an etag and valid catalog rates', () => {
    const catalog = [{ package: 235000, rate: { VND: 235000, USD: 10 } }];
    expect(parseCatalog(catalog, '"revision-1"').etag).toBe('"revision-1"');
    expect(() => parseCatalog(catalog, undefined)).toThrow();
    expect(() => parseCatalog(catalog, null)).toThrow();
    expect(() => parseCatalog([{ package: 235000 }], '"revision-1"')).toThrow(
      RequestError,
    );
  });
});
