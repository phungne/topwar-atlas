import { useQuery } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { refreshPricesUseCase } from './RefreshPricesUseCase';

export const useRefreshPrices = (gateway: ITopupGateway) =>
  useQuery(refreshPricesUseCase(gateway));
