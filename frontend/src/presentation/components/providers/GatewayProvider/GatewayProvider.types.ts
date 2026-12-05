import type { PropsWithChildren } from 'react';
import type { ITopupGateway } from '../../../../application/Topup/Topup';

export interface IGatewayProviderProps extends PropsWithChildren {
  gateway: ITopupGateway;
}
