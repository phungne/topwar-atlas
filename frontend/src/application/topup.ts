import type { CatalogPackage, PriceSnapshot } from '../domain/pricing';

export const ranges = ['today', '3d', '1w', '1m'] as const;
export type HistoryRange = typeof ranges[number];
export interface HistoryData { snapshots: PriceSnapshot[]; intervalMs?: number }
export interface VersionedCatalog { packages: CatalogPackage[]; etag: string }

export interface TopupGateway {
  latest(): Promise<PriceSnapshot>;
  history(range: HistoryRange, currency: string, signal: AbortSignal): Promise<HistoryData>;
  session(signal?: AbortSignal): Promise<boolean>;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  catalog(signal?: AbortSignal): Promise<VersionedCatalog>;
  saveCatalog(catalog: CatalogPackage[], etag: string): Promise<void>;
}

export function createTopupActions(gateway: TopupGateway) {
  return {
    refreshPrices: () => gateway.latest(),
    loadHistory: (range: HistoryRange, currency: string, signal: AbortSignal) => gateway.history(range, currency, signal),
    checkLogin: (signal: AbortSignal) => gateway.session(signal),
    logIn: (username: string, password: string) => gateway.login(username.trim(), password),
    logOut: () => gateway.logout(),
    loadPriceCatalog: (signal: AbortSignal) => gateway.catalog(signal),
    savePriceCatalog: (catalog: CatalogPackage[], etag: string) => gateway.saveCatalog(catalog, etag),
  };
}

export type TopupActions = ReturnType<typeof createTopupActions>;

export class GatewayError extends Error {
  constructor(readonly status: number, readonly code: string, readonly field?: string) {
    super(code);
  }
}
