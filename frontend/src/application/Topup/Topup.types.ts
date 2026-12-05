import type {
  CatalogPackage,
  PriceSnapshot,
} from '../../domain/Pricing/Pricing.types';
import type { HISTORY_RANGES } from '../../domain/constants/routing';

export type HistoryRange = (typeof HISTORY_RANGES)[number];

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
    range: HistoryRange,
    currency: string,
    signal: AbortSignal,
  ): Promise<IHistoryData>;
  session(signal?: AbortSignal): Promise<boolean>;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  catalog(signal?: AbortSignal): Promise<IVersionedCatalog>;
  saveCatalog(catalog: CatalogPackage[], etag: string): Promise<void>;
}
