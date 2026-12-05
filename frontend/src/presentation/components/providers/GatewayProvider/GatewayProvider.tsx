import { GatewayContext } from './GatewayContext';
import type { IGatewayProviderProps } from './GatewayProvider.types';

export const GatewayProvider = ({
  gateway,
  children,
}: IGatewayProviderProps) => (
  <GatewayContext.Provider value={gateway}>{children}</GatewayContext.Provider>
);
