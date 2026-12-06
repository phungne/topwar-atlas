import { useContext } from 'react';

import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { GatewayContext } from '../../components/providers/GatewayProvider/GatewayContext';

export const useGateway = (): ITopupGateway => {
  const gateway = useContext(GatewayContext);

  if (!gateway) {
    throw new Error('Topup gateway is not configured');
  }

  return gateway;
};
