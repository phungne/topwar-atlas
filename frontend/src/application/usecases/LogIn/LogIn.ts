import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../QueryKeys/QueryKeys';
import { expireSession } from '../ExpireSession/ExpireSession';
import type { ILoginVariables } from './LogIn.types';

export const loginMutationOptions = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: ({ username, password }: ILoginVariables) =>
      gateway.login(username, password),
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.session, true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
    },
    onError: (error) => {
      expireSession(queryClient, error);
    },
  });
