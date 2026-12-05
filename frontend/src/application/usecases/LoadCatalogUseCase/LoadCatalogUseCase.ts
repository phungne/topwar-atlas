import { type QueryClient, queryOptions } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';
import { expireSessionUseCase } from '../ExpireSessionUseCase/ExpireSessionUseCase';

export const loadCatalogUseCase = (
  gateway: ITopupGateway,
  enabled: boolean,
  queryClient: QueryClient,
) =>
  queryOptions({
    queryKey: QUERY_KEYS.catalog,
    queryFn: async ({ signal }) => {
      try {
        return await gateway.catalog(signal);
      } catch (error) {
        expireSessionUseCase(queryClient, error);
        throw error;
      }
    },
    enabled,
    retry: false,
  });
