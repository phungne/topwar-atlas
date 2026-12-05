import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../QueryKeys/QueryKeys';
import { expireSession } from '../ExpireSession/ExpireSession';
import type { ISaveCatalogVariables } from './SaveCatalog.types';

export const saveCatalogMutationOptions = (
  gateway: ITopupGateway,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: ({ catalog, etag }: ISaveCatalogVariables) =>
      gateway.saveCatalog(catalog, etag),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
    },
    onError: (error) => {
      expireSession(queryClient, error);
    },
  });
