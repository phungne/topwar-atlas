import type {
  IHistoryPoint,
  THistoryPointQuote,
} from '../../types/History/History.types';
import type { IPriceSnapshot } from '../../types/Pricing/Pricing.types';
import { pricingCore } from '../Pricing/PricingCore';
import type {
  IHistoryCore,
  IHistoryFilters,
  IHistoryPackageOption,
} from './HistoryCore.types';

export class HistoryCore implements IHistoryCore {
  buildTimeline = (
    snapshots: IPriceSnapshot[],
    intervalMs?: BASE.TNumber,
  ): IHistoryPoint[] => {
    const points: IHistoryPoint[] = [];
    const orderedSnapshots = [...snapshots].sort(
      (a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt),
    );

    for (const snapshot of orderedSnapshots) {
      const date = new Date(snapshot.capturedAt);
      const previous = points.at(-1);

      if (
        previous &&
        intervalMs &&
        date.getTime() - previous.date.getTime() > intervalMs * 1.5
      ) {
        const missingCount = Math.max(
          1,
          Math.round((date.getTime() - previous.date.getTime()) / intervalMs) -
            1,
        );

        for (let index = 1; index <= missingCount; index += 1) {
          points.push({
            date: new Date(previous.date.getTime() + intervalMs * index),
            snapshot: null,
          });
        }
      }

      points.push({ date, snapshot });
    }

    return points;
  };

  deriveFilters = (
    snapshots: IPriceSnapshot[],
    currency: string,
  ): IHistoryFilters => {
    const latestPackages = new Map<string, IHistoryPackageOption>();
    const orderedSnapshots = [...snapshots].sort(
      (a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt),
    );

    for (const snapshot of orderedSnapshots) {
      for (const pack of snapshot.packages) {
        const option = pack.options.find(
          (entry) => entry.currency === currency,
        );

        if (option) {
          latestPackages.set(pack.packageId, {
            packageId: pack.packageId,
            packageVnd: pack.packageVnd,
            nativeAmount: option.nativeAmount,
          });
        }
      }
    }

    const packages = [...latestPackages.values()].sort(
      (a, b) =>
        a.packageVnd - b.packageVnd || a.packageId.localeCompare(b.packageId),
    );

    return {
      prices: [
        ...new Set(packages.map(({ nativeAmount }) => nativeAmount)),
      ].sort((a, b) => a - b),
      packages,
    };
  };

  getQuote = (
    point: IHistoryPoint,
    packageId: IHistoryPackageOption['packageId'],
    channel: string,
  ): THistoryPointQuote => {
    if (!point.snapshot) {
      return null;
    }

    const pack = point.snapshot.packages.find(
      (entry) => entry.packageId === packageId,
    );

    if (!pack) {
      return null;
    }

    return (
      pricingCore
        .estimatePackage(pack, 5)
        .find((row) => row.currency === channel) ?? null
    );
  };
}

export const historyCore = new HistoryCore();
