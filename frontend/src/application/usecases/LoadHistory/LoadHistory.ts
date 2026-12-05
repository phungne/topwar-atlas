import { queryOptions } from '@tanstack/react-query';
import type {
  THistoryRange,
  ITopupGateway,
} from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../QueryKeys/QueryKeys';

export const historyOptions = (
  gateway: ITopupGateway,
  range: THistoryRange,
  currency: string,
) =>
  queryOptions({
    queryKey: queryKeys.history(range, currency),
    queryFn: ({ signal }) => gateway.history(range, currency, signal),
    retry: false,
  });
