import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';

export interface IQueryKeys {
  latest: readonly ['topup', 'latest'];
  gold: readonly ['topup', 'gold'];
  history: (
    range: THistoryRange,
    currency: string,
  ) => readonly ['topup', 'history', THistoryRange, string];
  session: readonly ['topup', 'session'];
  catalog: readonly ['topup', 'catalog'];
}
