import { mutationOptions, type QueryClient } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';
import { expireSessionUseCase } from '../ExpireSessionUseCase/ExpireSessionUseCase';
import type { ISaveCatalogParams } from './SaveCatalogUseCase.types';

export const saveCatalogUseCase = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
  onSaved: () => void,
) =>
  mutationOptions({
    mutationFn: ({ catalog, etag }: ISaveCatalogParams) =>
      gateway.saveCatalog(catalog, etag),
    onSuccess: async () => {
      onSaved();
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.catalog });
    },
    onError: (error) => {
      expireSessionUseCase(queryClient, error);
    },
  });
