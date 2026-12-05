import { queryOptions } from '@tanstack/react-query';

import type {
  ITopupGateway,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';

export const loadHistoryUseCase = (
  gateway: ITopupGateway,
  range: THistoryRange,
  currency: string,
) =>
  queryOptions({
    queryKey: QUERY_KEYS.history(range, currency),
    queryFn: ({ signal }) => gateway.history(range, currency, signal),
    retry: false,
  });
