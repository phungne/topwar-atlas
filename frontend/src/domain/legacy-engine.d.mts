// Types for the workspace's shared, I/O-free pricing engine.
declare module '*public/engine.mjs' {
  type PricePackage = import('./pricing').PricePackage;
  type PriceRow = import('./pricing').PriceRow;
  export const currencies: string[];
  export function isValidVisaPercent(value: unknown): boolean;
  export function selectPaymentPackage(packages: PricePackage[], denomination: number): PricePackage;
  export function calculatePaymentEstimates(packages: PricePackage[], visaPercent: string | number): Array<Omit<PricePackage, 'options'> & { options: PriceRow[] }>;
  export function normalizePaymentEstimateResponse(data: unknown): { generatedAt: string; packages: PricePackage[] };
}
