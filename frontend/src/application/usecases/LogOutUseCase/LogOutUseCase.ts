import { mutationOptions, type QueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';
import { expireSessionUseCase } from '../ExpireSessionUseCase/ExpireSessionUseCase';

export const logoutUseCase = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: () => gateway.logout(),
    onSuccess: () => {
      queryClient.setQueryData(QUERY_KEYS.session, false);
      queryClient.removeQueries({ queryKey: QUERY_KEYS.catalog });
    },
    onError: (error) => {
      expireSessionUseCase(queryClient, error);
    },
  });
