// Types for the workspace's shared, I/O-free pricing engine.
declare module '*public/engine.mjs' {
  type TPricePackage = import('./types/Pricing/Pricing.types').IPricePackage;
  type TPriceRow = import('./types/Pricing/Pricing.types').IPriceRow;
  export const currencies: string[];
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
