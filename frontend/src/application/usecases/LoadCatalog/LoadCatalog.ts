import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { expireSession } from '../ExpireSession/ExpireSession';
import { queryKeys } from '../QueryKeys/QueryKeys';

export const catalogOptions = (
  gateway: ITopupGateway,
  enabled: boolean,
  queryClient: QueryClient,
) =>
  queryOptions({
    queryKey: queryKeys.catalog,
    queryFn: async ({ signal }) => {
      try {
        return await gateway.catalog(signal);
      } catch (error) {
        expireSession(queryClient, error);
        throw error;
      }
    },
    enabled,
    retry: false,
  });
