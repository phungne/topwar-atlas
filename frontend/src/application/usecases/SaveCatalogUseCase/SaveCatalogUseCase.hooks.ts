import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { saveCatalogUseCase } from './SaveCatalogUseCase';

export const useSaveCatalog = (gateway: ITopupGateway, onSaved: () => void) => {
  const queryClient = useQueryClient();

  return useMutation(saveCatalogUseCase(gateway, queryClient, onSaved));
};
