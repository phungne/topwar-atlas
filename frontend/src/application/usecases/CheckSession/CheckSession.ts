import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../QueryKeys/QueryKeys';
import { expireSession } from '../ExpireSession/ExpireSession';

export const sessionOptions = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  queryOptions({
    queryKey: queryKeys.session,
    queryFn: async ({ signal }) => {
      try {
        return await gateway.session(signal);
      } catch (error) {
        expireSession(queryClient, error);
        throw error;
      }
    },
    retry: false,
  });
