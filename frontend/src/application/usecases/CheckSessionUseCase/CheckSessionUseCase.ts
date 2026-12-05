import { type QueryClient, queryOptions } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';
import { expireSessionUseCase } from '../ExpireSessionUseCase/ExpireSessionUseCase';

export const checkSessionUseCase = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  queryOptions({
    queryKey: QUERY_KEYS.session,
    queryFn: async ({ signal }) => {
      try {
        return await gateway.session(signal);
      } catch (error) {
        expireSessionUseCase(queryClient, error);
        throw error;
      }
    },
    retry: false,
  });
