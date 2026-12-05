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
