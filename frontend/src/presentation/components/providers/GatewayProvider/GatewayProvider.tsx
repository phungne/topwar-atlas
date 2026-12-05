import type { IGatewayProviderProps } from './GatewayProvider.types';
import { GatewayContext } from './GatewayContext';

export const GatewayProvider = ({
  gateway,
  children,
}: IGatewayProviderProps) => (
  <GatewayContext.Provider value={gateway}>{children}</GatewayContext.Provider>
);
