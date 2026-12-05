import type { IPriceRow, IPriceSnapshot } from '../Pricing/Pricing.types';

export interface IHistoryPoint {
  date: Date;
  snapshot: IPriceSnapshot | null;
}

export type THistoryPointQuote = IPriceRow | null;
