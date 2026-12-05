import type { HistoryRange } from '../../Topup/Topup';

export interface IQueryKeys {
  latest: readonly ['topup', 'latest'];
  history: (
    range: HistoryRange,
    currency: string,
  ) => readonly ['topup', 'history', HistoryRange, string];
  session: readonly ['topup', 'session'];
  catalog: readonly ['topup', 'catalog'];
}
