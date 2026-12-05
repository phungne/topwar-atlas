export interface DraftRate {
  id: number;
  code: string;
  amount: string;
}

export interface DraftPackage {
  denomination: number;
  rates: DraftRate[];
}
