import { queryOptions } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';

export const refreshPricesUseCase = (gateway: ITopupGateway) =>
  queryOptions({
    queryKey: QUERY_KEYS.latest,
    queryFn: ({ signal }) => gateway.latest(signal),
    staleTime: Infinity,
    retry: false,
  });
