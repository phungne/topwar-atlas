import { queryOptions } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';

export const refreshGoldUseCase = (gateway: ITopupGateway) =>
  queryOptions({
    queryKey: QUERY_KEYS.gold,
    queryFn: ({ signal }) => gateway.gold(signal),
    staleTime: 0,
    retry: false,
  });
