import type { HISTORY_RANGES } from '../../constants/routing';
import type { ICatalogPackage } from '../Catalog/Catalog.types';
import type { IPriceSnapshot } from '../Pricing/Pricing.types';

export type THistoryRange = (typeof HISTORY_RANGES)[number];

export interface IHistoryData {
  snapshots: IPriceSnapshot[];
  intervalMs?: number;
}

export interface IVersionedCatalog {
  packages: ICatalogPackage[];
  etag: string;
}

export interface ITopupGateway {
  latest(signal?: AbortSignal): Promise<IPriceSnapshot>;
  history(
    range: THistoryRange,
    currency: string,
    signal: AbortSignal,
  ): Promise<IHistoryData>;
  session(signal?: AbortSignal): Promise<boolean>;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  catalog(signal?: AbortSignal): Promise<IVersionedCatalog>;
  saveCatalog(catalog: ICatalogPackage[], etag: string): Promise<void>;
}
