import { rankOptions, type PriceSnapshot } from '../Pricing/Pricing';
import type { HistoryPoint } from './History.types';
export type { HistoryPoint } from './History.types';

export const buildTimeline = (
  snapshots: PriceSnapshot[],
  intervalMs?: number,
): HistoryPoint[] => {
  const points: HistoryPoint[] = [];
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

export const getQuote = (
  point: HistoryPoint,
  denomination: number,
  channel: string,
) => {
  if (!point.snapshot) return null;
  return (
    rankOptions(point.snapshot, denomination, 5).find(
      (row) => row.currency === channel,
    ) ?? null
  );
};
