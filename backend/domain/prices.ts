import type { TPriceOption, TPricePackage } from '../../public/engine.mjs';
import { BASE_CURRENCY, BENCHMARK_VND } from '../../public/engine.mjs';
export { validatePrices } from '../../public/engine.mjs';

type TFxDetails = Omit<
  TPriceOption,
  'currency' | 'nativeAmount' | 'estimateVnd'
>;

export function estimatePackages(
  packages: ReadonlyMap<number, ReadonlyMap<string, number>>,
  fx: ReadonlyMap<string, TFxDetails>,
): TPricePackage[] {
  const benchmark = packages.get(BENCHMARK_VND);

  if (!benchmark) {
    throw new Error('PRICE_DATA_UNAVAILABLE');
  }

  return [...packages].map(([packageVnd, prices]) => ({
    packageId: `package-${packageVnd}-vnd`,
    packageVnd,
    options: [...benchmark].map(([currency, benchmarkAmount]) => {
      const nativeAmount =
        prices.get(currency) ?? benchmarkAmount * (packageVnd / BENCHMARK_VND);
      const noFx = {
        vndPerUnit: null,
        fxLastUpdatedAt: null,
        fxEvidence: null,
      };

      if (currency === BASE_CURRENCY) {
        return {
          currency,
          nativeAmount,
          ...noFx,
          fxStatus: 'not-required',
          vndPerUnit: 1,
        };
      }
      return {
        currency,
        nativeAmount,
        ...(fx.get(currency) ?? { ...noFx, fxStatus: 'unavailable' }),
      };
    }),
  }));
}
