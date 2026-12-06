import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { logoutUseCase } from './LogOutUseCase';

export const useLogOut = (gateway: ITopupGateway) => {
  const queryClient = useQueryClient();

  return useMutation(logoutUseCase(gateway, queryClient));
};
