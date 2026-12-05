import { queryOptions } from '@tanstack/react-query';
import type { ITopupGateway } from '../../Topup/Topup';
import { queryKeys } from '../QueryKeys/QueryKeys';

export const latestPricesOptions = (gateway: ITopupGateway) =>
  queryOptions({
    queryKey: queryKeys.latest,
    queryFn: ({ signal }) => gateway.latest(signal),
    enabled: false,
    staleTime: Infinity,
    retry: false,
  });
