import { useQuery } from '@tanstack/react-query';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { refreshGoldUseCase } from './RefreshGoldUseCase';

export const useRefreshGold = (gateway: ITopupGateway) =>
  useQuery(refreshGoldUseCase(gateway));
