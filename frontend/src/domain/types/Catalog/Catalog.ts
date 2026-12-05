import { currencies, type CatalogPackage } from '../Pricing/Pricing';
import type { DraftPackage, DraftRate } from './Catalog.types';
export type { DraftPackage, DraftRate } from './Catalog.types';

export const createDraft = (catalog: CatalogPackage[]): DraftPackage[] => {
  return catalog.map((pack) => ({
    denomination: pack.package,
    rates: Object.entries(pack.rate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, amount], id) => ({
        id,
        code,
        amount: String(amount),
      })),
  }));
};

export const validateDraft = (
  draft: DraftPackage[],
): CatalogPackage[] | null => {
  const packages: CatalogPackage[] = [];
  for (const pack of draft) {
    const rate: Record<string, number> = {};
    if (!pack.rates.length) return null;
    for (const row of pack.rates) {
      const amount = Number(row.amount);
      if (!validRate(row) || Object.hasOwn(rate, row.code)) return null;
      rate[row.code] = amount;
    }
    if (
      rate.VND !== pack.denomination ||
      (pack.denomination === 235000 &&
        currencies.some((currency) => !Object.hasOwn(rate, currency)))
    )
      return null;
    packages.push({ package: pack.denomination, rate });
  }
  return packages;
};

export const validRate = (row: DraftRate): boolean => {
  const amount = Number(row.amount);
  return (
    currencies.includes(row.code) &&
    Boolean(row.amount.trim()) &&
    Number.isFinite(amount) &&
    amount > 0
  );
};
