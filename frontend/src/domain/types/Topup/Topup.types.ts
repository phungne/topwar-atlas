import type { HISTORY_RANGES } from '../../constants/routing';
import type { CatalogPackage, PriceSnapshot } from '../Pricing/Pricing.types';

export type THistoryRange = (typeof HISTORY_RANGES)[number];

export interface IHistoryData {
  snapshots: PriceSnapshot[];
  intervalMs?: number;
}

export interface IVersionedCatalog {
  packages: CatalogPackage[];
  etag: string;
}

export interface ITopupGateway {
  latest(signal?: AbortSignal): Promise<PriceSnapshot>;
  history(
    range: THistoryRange,
    currency: string,
    signal: AbortSignal,
  ): Promise<IHistoryData>;
  session(signal?: AbortSignal): Promise<boolean>;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  catalog(signal?: AbortSignal): Promise<IVersionedCatalog>;
  saveCatalog(catalog: CatalogPackage[], etag: string): Promise<void>;
}
