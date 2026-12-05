export interface ICompareRow {
  id: string;
  native: string;
  total: number | null;
  rate: string;
  status: string;
  stale: boolean;
  fxDate: string;
  provider: string;
  beforeFee: number | null;
}
