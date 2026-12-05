export interface ICompareRow {
  id: string;
  native: string;
  total: number | null;
  rate: string;
  status: string;
  stale: boolean;
  country: string;
  beforeFee: number | null;
}
