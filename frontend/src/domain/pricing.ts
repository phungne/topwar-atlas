import { calculatePaymentEstimates, currencies, isValidVisaPercent, selectPaymentPackage } from '../../../public/engine.mjs';

export type FxStatus = 'fresh' | 'stale' | 'unavailable' | 'not-required';

export interface PriceOption {
  currency: string;
  nativeAmount: number;
  fxStatus: FxStatus;
  vndPerUnit: number | null;
  fxLastUpdatedAt: string | null;
  fxEvidence: { selectedProvider: string | null } | null;
}

export interface PricePackage {
  packageId: string;
  packageVnd: number;
  options: PriceOption[];
}

export interface PriceSnapshot {
  generatedAt: string;
  capturedAt: string;
  packages: PricePackage[];
}

export interface PriceRow extends PriceOption {
  estimateVnd: number | null;
}

export interface CatalogPackage {
  package: number;
  rate: Record<string, number>;
}

export const funtapPackages = new Map([
  [26000, 192], [52000, 384], [104000, 800], [131000, 960],
  [235000, 1920], [529000, 4096], [1299000, 10496], [2649000, 20736],
]);
export const denominations = [...funtapPackages.keys()];

export function validTicketPrice(value: string): boolean {
  const amount = Number(value);
  return Number.isInteger(amount) && amount > 0 && Number.isSafeInteger(amount * 20736);
}
export { currencies, isValidVisaPercent };

export function rankOptions(snapshot: PriceSnapshot, denomination: number, fee: string | number): PriceRow[] {
  const pack = selectPaymentPackage(snapshot.packages, denomination);
  return calculatePaymentEstimates([pack], fee)[0].options;
}

export function funtapCost(denomination: number, unitPrice: string): number | null {
  const tickets = funtapPackages.get(denomination);
  return validTicketPrice(unitPrice) && tickets !== undefined ? tickets * Number(unitPrice) : null;
}
