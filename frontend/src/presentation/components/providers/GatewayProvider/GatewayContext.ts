import { createContext } from 'react';

import type { ITopupGateway } from '../../../../domain/types/Topup/Topup.types';

export const GatewayContext = createContext<ITopupGateway | null>(null);
