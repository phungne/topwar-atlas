import type { QueryClient } from '@tanstack/react-query';

import { RequestError } from '../../../domain/types/Request/Request';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';

export const expireSessionUseCase = (
  queryClient: QueryClient,
  error: unknown,
): boolean => {
  if (!(error instanceof RequestError) || error.status !== 401) {
    return false;
  }

  queryClient.setQueryData(QUERY_KEYS.session, false);
  queryClient.removeQueries({ queryKey: QUERY_KEYS.catalog });

  return true;
};
