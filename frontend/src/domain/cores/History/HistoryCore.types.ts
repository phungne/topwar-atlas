import type {
  IHistoryPoint,
  THistoryPointQuote,
} from '../../types/History/History.types';
import type { IPriceSnapshot } from '../../types/Pricing/Pricing.types';

export interface IHistoryCore {
  buildTimeline: (
    snapshots: IPriceSnapshot[],
    intervalMs?: BASE.TNumber,
  ) => IHistoryPoint[];
  getQuote: (
    point: IHistoryPoint,
    denomination: number,
    channel: string,
  ) => THistoryPointQuote;
}
