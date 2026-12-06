export interface ICompareRow {
  id: string;
  native: string;
  total: BASE.TNullableNumber;
  rate: string;
  status: string;
  stale: boolean;
  country: string;
  beforeFee: BASE.TNullableNumber;
}
