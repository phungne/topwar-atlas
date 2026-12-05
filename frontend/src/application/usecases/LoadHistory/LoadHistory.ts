import { queryOptions } from '@tanstack/react-query';
import type { HistoryRange, ITopupGateway } from '../../Topup/Topup';
import { queryKeys } from '../QueryKeys/QueryKeys';

export const historyOptions = (
  gateway: ITopupGateway,
  range: HistoryRange,
  currency: string,
) =>
  queryOptions({
    queryKey: queryKeys.history(range, currency),
    queryFn: ({ signal }) => gateway.history(range, currency, signal),
    retry: false,
  });
