import { queryOptions } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { LATEST_SNAPSHOT_STALE_MS } from '../../constants/LatestSnapshot/LatestSnapshot.constants';
import { QUERY_KEYS } from '../../constants/QueryKeys/QueryKeys.constants';

export const refreshPricesUseCase = (gateway: ITopupGateway) =>
  queryOptions({
    queryKey: QUERY_KEYS.latest,
    queryFn: ({ signal }) => gateway.latest(signal),
    staleTime: LATEST_SNAPSHOT_STALE_MS,
    retry: false,
  });
