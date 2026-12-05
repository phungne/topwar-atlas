import { mutationOptions, type QueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';
import { expireSessionUseCase } from '../ExpireSessionUseCase/ExpireSessionUseCase';
import type { ILoginParams } from './LogInUseCase.types';

export const loginUseCase = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: ({ username, password }: ILoginParams) =>
      gateway.login(username, password),
    onSuccess: () => {
      queryClient.setQueryData(QUERY_KEYS.session, true);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.catalog });
    },
    onError: (error) => {
      expireSessionUseCase(queryClient, error);
    },
  });
