export type TFxStatus = 'fresh' | 'stale' | 'unavailable' | 'not-required';

export interface IPriceOption {
  currency: BASE.TRequiredString;
  nativeAmount: BASE.TRequiredNumber;
  fxStatus: TFxStatus;
  vndPerUnit: BASE.TNullableNumber;
  fxLastUpdatedAt: BASE.TNullableString;
  fxEvidence: { selectedProvider: BASE.TNullableString } | null;
}

export interface IPricePackage {
  packageId: BASE.TRequiredString;
  packageVnd: BASE.TRequiredNumber;
  options: IPriceOption[];
}

export interface IPriceSnapshot {
  generatedAt: BASE.TRequiredString;
  capturedAt: BASE.TRequiredString;
  packages: IPricePackage[];
}

export interface IPriceRow extends IPriceOption {
  estimateVnd: BASE.TNullableNumber;
}
