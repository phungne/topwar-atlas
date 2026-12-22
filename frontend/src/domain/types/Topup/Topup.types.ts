import type { HISTORY_RANGES } from '../../constants/routing';
import type { ICatalogPackage } from '../Catalog/Catalog.types';
import type { IPriceSnapshot } from '../Pricing/Pricing.types';

export type THistoryRange = (typeof HISTORY_RANGES)[number];

export interface IHistoryData {
  snapshots: IPriceSnapshot[];
  intervalMs?: BASE.TNumber;
}

export interface IVersionedCatalog {
  packages: ICatalogPackage[];
  etag: BASE.TRequiredString;
}

export type TGoldCurrency =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'KRW'
  | 'HKD'
  | 'TWD'
  | 'AED'
  | 'AUD'
  | 'BRL'
  | 'CAD'
  | 'CHF'
  | 'CLP'
  | 'CZK'
  | 'DKK'
  | 'EGP'
  | 'HUF'
  | 'IDR'
  | 'ILS'
  | 'INR'
  | 'JOD'
  | 'KZT'
  | 'MXN'
  | 'MYR'
  | 'NGN'
  | 'NOK'
  | 'NZD'
  | 'PHP'
  | 'PKR'
  | 'PLN'
  | 'QAR'
  | 'RON'
  | 'RUB'
  | 'SAR'
  | 'SEK'
  | 'SGD'
  | 'THB'
  | 'TRY'
  | 'UAH'
  | 'VND'
  | 'ZAR';

export interface IGoldCard {
  price: BASE.TRequiredNumber;
  gold: BASE.TRequiredNumber;
  bonus: BASE.TRequiredNumber;
  monthly: BASE.TRequiredBoolean;
}

export interface IGoldFx {
  fxStatus: 'fresh' | 'stale' | 'unavailable' | 'not-required';
  vndPerUnit: BASE.TNullableNumber;
  fxLastUpdatedAt: BASE.TNullableString;
  fxEvidence: { selectedProvider: BASE.TNullableString } | null;
}

export interface IGoldPackage {
  packageVnd: BASE.TRequiredNumber;
  rate: Record<TGoldCurrency, number>;
}

export interface IGoldData {
  schemaVersion: 1;
  observedAt: BASE.TRequiredString;
  source: 'official-static-json';
  offers: Record<TGoldCurrency, IGoldCard[]>;
  fx: Record<TGoldCurrency, IGoldFx>;
  packages: IGoldPackage[];
}

export interface ITopupGateway {
  latest(signal?: AbortSignal): Promise<IPriceSnapshot>;
  gold(signal?: AbortSignal): Promise<IGoldData>;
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
