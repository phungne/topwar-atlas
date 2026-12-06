import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { loginUseCase } from './LogInUseCase';

export const useLogIn = (gateway: ITopupGateway) => {
  const queryClient = useQueryClient();

  return useMutation(loginUseCase(gateway, queryClient));
};
