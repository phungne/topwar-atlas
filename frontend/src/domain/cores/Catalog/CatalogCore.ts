import type {
  ICatalogPackage,
  IDraftPackage,
  IDraftRate,
} from '../../types/Catalog/Catalog.types';
import { pricingCore } from '../Pricing/PricingCore';
import type { ICatalogCore } from './CatalogCore.types';

export class CatalogCore implements ICatalogCore {
  createDraft = (catalog: ICatalogPackage[]): IDraftPackage[] =>
    catalog.map((pack) => ({
      denomination: pack.package,
      rates: Object.entries(pack.rate)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, amount], id) => ({
          id,
          code,
          amount: String(amount),
        })),
    }));

  validateDraft = (draft: IDraftPackage[]): ICatalogPackage[] | null => {
    const packages: ICatalogPackage[] = [];

    for (const pack of draft) {
      const rate: Record<string, number> = {};

      if (!pack.rates.length) return null;

      for (const row of pack.rates) {
        const amount = Number(row.amount);

        if (!this.validRate(row) || Object.hasOwn(rate, row.code)) return null;
        rate[row.code] = amount;
      }

      if (
        rate.VND !== pack.denomination ||
        (pack.denomination === 235000 &&
          pricingCore.currencies.some(
            (currency) => !Object.hasOwn(rate, currency),
          ))
      )
        return null;

      packages.push({ package: pack.denomination, rate });
    }

    return packages;
  };

  validRate = (row: IDraftRate): boolean => {
    const amount = Number(row.amount);

    return (
      pricingCore.currencies.includes(row.code) &&
      Boolean(row.amount.trim()) &&
      Number.isFinite(amount) &&
      amount > 0
    );
  };
}

export const catalogCore = new CatalogCore();
