import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../QueryKeys/QueryKeys';
import { expireSession } from '../ExpireSession/ExpireSession';

export const logoutMutationOptions = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: () => gateway.logout(),
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.session, false);
      queryClient.removeQueries({ queryKey: queryKeys.catalog });
    },
    onError: (error) => {
      expireSession(queryClient, error);
    },
  });
