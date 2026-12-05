const benchmarkVnd = 235000;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validatePrices(document, currencies) {
  const allowedCurrencies = new Set(currencies);
  const fail = field => {
    throw Object.assign(new Error('INVALID_PRICE_FILE'), { field });
  };
  if (!Array.isArray(document) || document.length === 0) fail('packages');
  const packages = new Map();
  for (const [index, entry] of document.entries()) {
    const path = `packages.${index}`;
    if (!isRecord(entry) || Object.keys(entry).length !== 2 || !isRecord(entry.rate)) fail(path);
    if (!Number.isSafeInteger(entry.package) || entry.package <= 0 || packages.has(entry.package)) {
      fail(`${path}.package`);
    }
    const prices = new Map();
    for (const [currency, amount] of Object.entries(entry.rate)) {
      if (!allowedCurrencies.has(currency) || !Number.isFinite(amount) ||
          amount <= 0 || amount > Number.MAX_SAFE_INTEGER) fail(`${path}.rate.${currency}`);
      prices.set(currency, amount);
    }
    if (prices.get('VND') !== entry.package) fail(`${path}.rate.VND`);
    if (entry.package === benchmarkVnd && prices.size !== currencies.length) fail(`${path}.rate`);
    packages.set(entry.package, prices);
  }
  if (!packages.has(benchmarkVnd)) fail('benchmark');
  return packages;
}

export function estimatePackages(packages, fx) {
  return [...packages].map(([packageVnd, prices]) => ({
    packageId: `package-${packageVnd}-vnd`,
    packageVnd,
    options: [...packages.get(benchmarkVnd)].map(([currency, benchmarkAmount]) => {
      const nativeAmount = prices.get(currency) ?? benchmarkAmount * (packageVnd / benchmarkVnd);
      const noFx = { vndPerUnit: null, fxLastUpdatedAt: null, fxEvidence: null };
      if (currency === 'VND') {
        return { currency, nativeAmount, ...noFx, fxStatus: 'not-required', vndPerUnit: 1 };
      }
      return { currency, nativeAmount, ...(fx.get(currency) ?? { ...noFx, fxStatus: 'unavailable' }) };
    }),
  }));
}
