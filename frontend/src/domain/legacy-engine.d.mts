// Types for the workspace's shared, I/O-free pricing engine.
declare module '*public/engine.mjs' {
  export const BASE_CURRENCY: 'VND';
  export const INVALID_PRICE_FILE: 'INVALID_PRICE_FILE';
  type TPricePackage = import('./types/Pricing/Pricing.types').IPricePackage;
  type TPriceRow = import('./types/Pricing/Pricing.types').IPriceRow;
  export const currencies: NonNullable<BASE.TStringArray>;
  export const BENCHMARK_VND: number;
  export const PAYMENT_SCHEMA_VERSION: 2;
  export const PAYMENT_EVIDENCE_PROVIDERS: readonly string[];
  export const PAYMENT_EVIDENCE_STATUSES: readonly string[];
  export function isPaymentFxStatus(
    value: unknown,
  ): value is TPriceRow['fxStatus'];
  export function isCatalogRateAmount(amount: number): boolean;
  export function validatePrices(
    document: unknown,
    currencies: readonly string[],
  ): Map<number, Map<string, number>>;
  export function isDailyFxSnapshotStale(
    capturedAt: string,
    now: number,
  ): boolean;
  export function comparePaymentTotals(
    a: BASE.TNullableNumber,
    b: BASE.TNullableNumber,
    aKey: string,
    bKey: string,
    descending?: boolean,
  ): number;
  export function isValidVisaPercent(value: unknown): boolean;
  export function selectPaymentPackage(
    packages: TPricePackage[],
    denomination: number,
  ): TPricePackage;
  export function calculatePaymentEstimates(
    packages: TPricePackage[],
    visaPercent: string | number,
  ): Array<Omit<TPricePackage, 'options'> & { options: TPriceRow[] }>;
  export function normalizePaymentEstimateResponse(data: unknown): {
    generatedAt: string;
    packages: TPricePackage[];
  };
}
