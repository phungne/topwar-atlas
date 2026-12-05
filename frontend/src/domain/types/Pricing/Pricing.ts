import {
  calculatePaymentEstimates,
  currencies,
  isValidVisaPercent,
  selectPaymentPackage,
} from '../../../../../public/engine.mjs';

import type { PriceRow, PriceSnapshot } from './Pricing.types';
export type {
  CatalogPackage,
  FxStatus,
  PriceOption,
  PricePackage,
  PriceRow,
  PriceSnapshot,
} from './Pricing.types';

export const funtapPackages = new Map([
  [26000, 192],
  [52000, 384],
  [104000, 800],
  [131000, 960],
  [235000, 1920],
  [529000, 4096],
  [1299000, 10496],
  [2649000, 20736],
]);
export const denominations = [...funtapPackages.keys()];

export const validTicketPrice = (value: string): boolean => {
  const amount = Number(value);
  return (
    Number.isInteger(amount) &&
    amount > 0 &&
    Number.isSafeInteger(amount * 20736)
  );
};
export { currencies, isValidVisaPercent };

export const rankOptions = (
  snapshot: PriceSnapshot,
  denomination: number,
  fee: string | number,
): PriceRow[] => {
  const pack = selectPaymentPackage(snapshot.packages, denomination);
  const result = calculatePaymentEstimates([pack], fee)[0];
  return result ? result.options : [];
};

export const funtapCost = (
  denomination: number,
  unitPrice: string,
): number | null => {
  const tickets = funtapPackages.get(denomination);
  return validTicketPrice(unitPrice) && tickets !== undefined
    ? tickets * Number(unitPrice)
    : null;
};
