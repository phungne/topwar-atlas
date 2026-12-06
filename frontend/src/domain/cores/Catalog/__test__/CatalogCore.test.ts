import { expect, it } from 'vitest';

import { BENCHMARK_VND } from '../../../../../../public/engine.mjs';
import { pricingCore } from '../../Pricing/PricingCore';
import { catalogCore } from '../CatalogCore';

const benchmark = {
  package: BENCHMARK_VND,
  rate: Object.fromEntries(
    pricingCore.currencies.map((code) => [
      code,
      code === 'VND' ? BENCHMARK_VND : 1,
    ]),
  ),
};

it('converts an unchanged valid catalog without changing its DTO', () => {
  const catalog = [benchmark, { package: 1, rate: { VND: 1 } }];

  expect(catalogCore.validateDraft(catalogCore.createDraft(catalog))).toEqual(
    catalog,
  );
});

it.each([
  ['a missing benchmark', [{ package: 1, rate: { VND: 1 } }]],
  ['duplicate denominations', [benchmark, benchmark]],
  [
    'an unsupported currency',
    [{ ...benchmark, rate: { ...benchmark.rate, ZZZ: 1 } }],
  ],
  [
    'an out-of-range rate',
    [
      {
        ...benchmark,
        rate: { ...benchmark.rate, USD: Number.MAX_SAFE_INTEGER + 1 },
      },
    ],
  ],
  [
    'a rate that underflows in a derived package',
    [
      { ...benchmark, rate: { ...benchmark.rate, USD: Number.MIN_VALUE } },
      { package: 1, rate: { VND: 1 } },
    ],
  ],
])('rejects %s before submitting', (_reason, catalog) => {
  expect(
    catalogCore.validateDraft(catalogCore.createDraft(catalog)),
  ).toBeNull();
});
