export type TPriceOption = {
  currency: string;
  estimateVnd?: number | null;
  fxEvidence: { selectedProvider: string | null } | null;
  fxLastUpdatedAt: string | null;
  fxStatus: 'fresh' | 'stale' | 'unavailable' | 'not-required';
  nativeAmount: number;
  vndPerUnit: number | null;
};

export type TPricePackage = {
  options: TPriceOption[];
  packageId: string;
  packageVnd: number;
};

export const BASE_CURRENCY: string;
export const BENCHMARK_VND: number;
export const DAILY_FX_WINDOW_MS: number;
export const DAILY_FX_CADENCE_MS: number;
export const DAILY_FX_START_UTC_MS: number;
export const INVALID_PRICE_FILE: string;
export const PAYMENT_EVIDENCE_PROVIDERS: readonly string[];
export const PAYMENT_EVIDENCE_STATUSES: readonly string[];
export const PAYMENT_SCHEMA_VERSION: 2;
export const currencies: string[];

export function aggregateFxProviderValues(
  values: unknown,
): Record<string, { rate: number; sources: string[]; estimated: boolean }>;
export function calculatePaymentEstimates(
  packages: TPricePackage[],
  visaPercent: string | number,
): Array<
  Omit<TPricePackage, 'options'> & {
    options: Array<TPriceOption & { estimateVnd: number | null }>;
  }
>;
export function comparePaymentTotals(
  a: number | null,
  b: number | null,
  aKey: string,
  bKey: string,
  descending?: boolean,
): number;
export function isCatalogRateAmount(amount: number): boolean;
export function isDailyFxSnapshotStale(value: string, now: number): boolean;
export function isValidIsoDate(value: unknown): value is string;
export function isPaymentFxStatus(
  value: unknown,
): value is TPriceOption['fxStatus'];
export function isValidVisaPercent(value: unknown): boolean;
export function normalizePaymentEstimateResponse(value: unknown): {
  generatedAt: string;
  packages: TPricePackage[];
  schemaVersion: typeof PAYMENT_SCHEMA_VERSION;
};
export function normalizeRates(
  rows: unknown,
  base: string,
): Record<string, { rate: number; date: string | null }>;
export function normalizeTopWarOffers(value: unknown): unknown[];
export function rankTopWarOffers(
  offers: unknown[],
  context: {
    calculatedAt?: string;
    date?: string;
    fx?: unknown;
    fxStatus?: string;
    topWarStatus?: string;
  },
): { offers: Array<{ rankable: boolean }>; tied: boolean };
export function selectPaymentPackage(
  packages: TPricePackage[],
  denomination: number,
): TPricePackage;
export function validatePrices(
  value: unknown,
  currencies: readonly string[],
): Map<number, Map<string, number>>;
