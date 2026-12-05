import type { HistoryRange } from '../../Topup/Topup';
import type { IQueryKeys } from './QueryKeys.types';

export const queryKeys: IQueryKeys = {
  latest: ['topup', 'latest'] as const,
  history: (range: HistoryRange, currency: string) =>
    ['topup', 'history', range, currency] as const,
  session: ['topup', 'session'] as const,
  catalog: ['topup', 'catalog'] as const,
};
