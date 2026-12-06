import {
  BASE_CURRENCY,
  INVALID_PRICE_FILE,
  isCatalogRateAmount,
  validatePrices,
} from '../../../../../public/engine.mjs';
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
          isBaseRate: code === BASE_CURRENCY,
          code,
          amount: String(amount),
        })),
    }));

  validateDraft = (draft: IDraftPackage[]): ICatalogPackage[] | null => {
    const packages: ICatalogPackage[] = [];

    for (const pack of draft) {
      const rate: Record<string, number> = {};

      if (!pack.rates.length) {
        return null;
      }

      for (const row of pack.rates) {
        const amount = Number(row.amount);

        if (!this.validRate(row) || Object.hasOwn(rate, row.code)) {
          return null;
        }

        rate[row.code] = amount;
      }

      packages.push({ package: pack.denomination, rate });
    }

    try {
      validatePrices(packages, pricingCore.currencies);

      return packages;
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === INVALID_PRICE_FILE
      ) {
        return null;
      }

      throw error;
    }
  };

  validRate = (row: IDraftRate): boolean => {
    const amount = Number(row.amount);

    return (
      pricingCore.currencies.includes(row.code) &&
      Boolean(row.amount.trim()) &&
      isCatalogRateAmount(amount)
    );
  };
}

export const catalogCore = new CatalogCore();
