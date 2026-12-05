import type { PriceSnapshot } from '../Pricing/Pricing.types';

export interface HistoryPoint {
  date: Date;
  snapshot: PriceSnapshot | null;
}
