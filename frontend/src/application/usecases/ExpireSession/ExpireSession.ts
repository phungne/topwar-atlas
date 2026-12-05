import type { QueryClient } from '@tanstack/react-query';
import { RequestError } from '../../../domain/types/Request/Request';
import { queryKeys } from '../QueryKeys/QueryKeys';

export const expireSession = (
  queryClient: QueryClient,
  error: unknown,
): boolean => {
  if (!(error instanceof RequestError) || error.status !== 401) return false;
  queryClient.setQueryData(queryKeys.session, false);
  queryClient.removeQueries({ queryKey: queryKeys.catalog });
  return true;
};
