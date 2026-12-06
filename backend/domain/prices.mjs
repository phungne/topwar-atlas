import { BASE_CURRENCY, BENCHMARK_VND } from '../../public/engine.mjs';
export { validatePrices } from '../../public/engine.mjs';

export function estimatePackages(packages, fx) {
  return [...packages].map(([packageVnd, prices]) => ({
    packageId: `package-${packageVnd}-vnd`,
    packageVnd,
    options: [...packages.get(BENCHMARK_VND)].map(([currency, benchmarkAmount]) => {
      const nativeAmount = prices.get(currency) ?? benchmarkAmount * (packageVnd / BENCHMARK_VND);
      const noFx = { vndPerUnit: null, fxLastUpdatedAt: null, fxEvidence: null };
      if (currency === BASE_CURRENCY) {
        return { currency, nativeAmount, ...noFx, fxStatus: 'not-required', vndPerUnit: 1 };
      }
      return { currency, nativeAmount, ...(fx.get(currency) ?? { ...noFx, fxStatus: 'unavailable' }) };
    }),
  }));
}
