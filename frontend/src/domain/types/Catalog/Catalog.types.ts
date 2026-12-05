export interface ICatalogPackage {
  package: number;
  rate: Record<string, number>;
}

export interface IDraftRate {
  id: number;
  code: string;
  amount: string;
}

export interface IDraftPackage {
  denomination: number;
  rates: IDraftRate[];
}
