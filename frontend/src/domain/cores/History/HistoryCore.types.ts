import type {
  IHistoryPoint,
  THistoryPointQuote,
} from '../../types/History/History.types';
import type { IPriceSnapshot } from '../../types/Pricing/Pricing.types';

export interface IHistoryPackageOption {
  packageId: string;
  packageVnd: number;
  nativeAmount: number;
}

export interface IHistoryFilters {
  prices: number[];
  packages: IHistoryPackageOption[];
}

export interface IHistoryCore {
  buildTimeline: (
    snapshots: IPriceSnapshot[],
    intervalMs?: BASE.TNumber,
  ) => IHistoryPoint[];
  deriveFilters: (
    snapshots: IPriceSnapshot[],
    currency: string,
  ) => IHistoryFilters;
  getQuote: (
    point: IHistoryPoint,
    packageId: IHistoryPackageOption['packageId'],
    channel: string,
  ) => THistoryPointQuote;
}
