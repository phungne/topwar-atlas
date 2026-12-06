import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { loadCatalogUseCase } from './LoadCatalogUseCase';

export const useLoadCatalog = (gateway: ITopupGateway, enabled: boolean) => {
  const queryClient = useQueryClient();

  return useQuery(loadCatalogUseCase(gateway, enabled, queryClient));
};
