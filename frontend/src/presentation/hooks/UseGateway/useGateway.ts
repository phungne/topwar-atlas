import { useContext } from 'react';
import { GatewayContext } from '../../components/providers/GatewayProvider/GatewayContext';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';

export const useGateway = (): ITopupGateway => {
  const gateway = useContext(GatewayContext);
  if (!gateway) throw new Error('Topup gateway is not configured');
  return gateway;
};
