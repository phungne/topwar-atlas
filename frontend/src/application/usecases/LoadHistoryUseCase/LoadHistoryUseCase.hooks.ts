import { useQuery } from '@tanstack/react-query';

import type {
  ITopupGateway,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';
import { loadHistoryUseCase } from './LoadHistoryUseCase';

export const useLoadHistory = (
  gateway: ITopupGateway,
  range: THistoryRange,
  currency: string,
) => useQuery(loadHistoryUseCase(gateway, range, currency));
