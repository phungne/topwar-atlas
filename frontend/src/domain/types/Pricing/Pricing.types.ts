export type TFxStatus = 'fresh' | 'stale' | 'unavailable' | 'not-required';

export interface IPriceOption {
  currency: string;
  nativeAmount: number;
  fxStatus: TFxStatus;
  vndPerUnit: number | null;
  fxLastUpdatedAt: string | null;
  fxEvidence: { selectedProvider: string | null } | null;
}

export interface IPricePackage {
  packageId: string;
  packageVnd: number;
  options: IPriceOption[];
}

export interface IPriceSnapshot {
  generatedAt: string;
  capturedAt: string;
  packages: IPricePackage[];
}

export interface IPriceRow extends IPriceOption {
  estimateVnd: number | null;
}
