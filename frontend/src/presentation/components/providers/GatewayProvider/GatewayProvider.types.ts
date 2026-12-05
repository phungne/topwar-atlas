import type { PropsWithChildren } from 'react';

import type { ITopupGateway } from '../../../../domain/types/Topup/Topup.types';

export interface IGatewayProviderProps extends PropsWithChildren {
  gateway: ITopupGateway;
}
