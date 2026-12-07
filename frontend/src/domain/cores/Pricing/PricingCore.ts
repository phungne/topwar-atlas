import {
  calculatePaymentEstimates,
  currencies,
  isValidVisaPercent,
  selectPaymentPackage,
} from '../../../../../public/engine.mjs';
import type {
  IPricePackage,
  IPriceRow,
  IPriceSnapshot,
} from '../../types/Pricing/Pricing.types';
import type { IPricingCore } from './PricingCore.types';

export class PricingCore implements IPricingCore {
  readonly currencies = currencies;
  readonly funtapPackages = new Map([
    [26000, 192],
    [52000, 384],
    [104000, 800],
    [131000, 960],
    [235000, 1920],
    [529000, 4096],
    [1299000, 10496],
    [2649000, 20736],
  ]);
  readonly denominations = [...this.funtapPackages.keys()];

  isValidVisaPercent = isValidVisaPercent;

  estimatePackage = (pack: IPricePackage, fee: string | number): IPriceRow[] =>
    calculatePaymentEstimates([pack], fee)[0]?.options ?? [];

  validTicketPrice = (value: string): boolean => {
    const amount = Number(value);

    return (
      Number.isInteger(amount) &&
      amount > 0 &&
      Number.isSafeInteger(amount * 20736)
    );
  };

  rankOptions = (
    snapshot: IPriceSnapshot,
    denomination: number,
    fee: string | number,
  ): IPriceRow[] => {
    const pack = selectPaymentPackage(snapshot.packages, denomination);
    const result = calculatePaymentEstimates([pack], fee)[0];

    return result ? result.options : [];
  };

  funtapCost = (
    denomination: number,
    unitPrice: string,
  ): BASE.TNullableNumber => {
    const tickets = this.funtapPackages.get(denomination);

    return this.validTicketPrice(unitPrice) && tickets !== undefined
      ? tickets * Number(unitPrice)
      : null;
  };
}

export const pricingCore = new PricingCore();
