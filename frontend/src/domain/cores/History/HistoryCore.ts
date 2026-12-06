import type {
  IHistoryPoint,
  THistoryPointQuote,
} from '../../types/History/History.types';
import type { IPriceSnapshot } from '../../types/Pricing/Pricing.types';
import { pricingCore } from '../Pricing/PricingCore';
import type { IHistoryCore } from './HistoryCore.types';

export class HistoryCore implements IHistoryCore {
  buildTimeline = (
    snapshots: IPriceSnapshot[],
    intervalMs?: BASE.TNumber,
  ): IHistoryPoint[] => {
    const points: IHistoryPoint[] = [];

    for (const snapshot of snapshots) {
      const date = new Date(snapshot.capturedAt);
      const previous = points.at(-1);

      if (
        previous &&
        intervalMs &&
        date.getTime() - previous.date.getTime() > intervalMs * 1.5
      ) {
        points.push({
          date: new Date((date.getTime() + previous.date.getTime()) / 2),
          snapshot: null,
        });
      }

      points.push({ date, snapshot });
    }

    return points;
  };

  getQuote = (
    point: IHistoryPoint,
    denomination: number,
    channel: string,
  ): THistoryPointQuote => {
    if (!point.snapshot) {
      return null;
    }

    return (
      pricingCore
        .rankOptions(point.snapshot, denomination, 5)
        .find((row) => row.currency === channel) ?? null
    );
  };
}

export const historyCore = new HistoryCore();
