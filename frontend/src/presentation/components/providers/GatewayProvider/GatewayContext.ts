import { createContext } from 'react';
import type { ITopupGateway } from '../../../../application/Topup/Topup';

export const GatewayContext = createContext<ITopupGateway | null>(null);
