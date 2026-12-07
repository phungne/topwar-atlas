import type {
  IPricePackage,
  IPriceRow,
  IPriceSnapshot,
} from '../../types/Pricing/Pricing.types';

export interface IPricingCore {
  readonly currencies: readonly string[];
  readonly denominations: readonly number[];
  readonly funtapPackages: ReadonlyMap<number, number>;
  funtapCost: (denomination: number, unitPrice: string) => BASE.TNullableNumber;
  isValidVisaPercent: (value: unknown) => boolean;
  estimatePackage: (pack: IPricePackage, fee: string | number) => IPriceRow[];
  rankOptions: (
    snapshot: IPriceSnapshot,
    denomination: number,
    fee: string | number,
  ) => IPriceRow[];
  validTicketPrice: (value: string) => boolean;
}
