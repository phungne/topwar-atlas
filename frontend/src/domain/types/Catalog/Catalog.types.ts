export interface ICatalogPackage {
  package: BASE.TRequiredNumber;
  rate: Record<BASE.TRequiredString, BASE.TRequiredNumber>;
}

export interface IDraftRate {
  id: BASE.TRequiredNumber;
  isBaseRate: BASE.TRequiredBoolean;
  code: BASE.TRequiredString;
  amount: BASE.TRequiredString;
}

export interface IDraftPackage {
  denomination: BASE.TRequiredNumber;
  rates: IDraftRate[];
}
