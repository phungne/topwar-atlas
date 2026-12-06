import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { checkSessionUseCase } from './CheckSessionUseCase';

export const useCheckSession = (gateway: ITopupGateway) => {
  const queryClient = useQueryClient();

  return useQuery(checkSessionUseCase(gateway, queryClient));
};
