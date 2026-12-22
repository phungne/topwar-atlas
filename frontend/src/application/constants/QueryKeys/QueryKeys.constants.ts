import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import type { IQueryKeys } from './QueryKeys.types';

export const QUERY_KEYS: IQueryKeys = {
  latest: ['topup', 'latest'] as const,
  gold: ['topup', 'gold'] as const,
  history: (range: THistoryRange, currency: string) =>
    ['topup', 'history', range, currency] as const,
  session: ['topup', 'session'] as const,
  catalog: ['topup', 'catalog'] as const,
};
