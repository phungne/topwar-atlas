import type {
  IHistoryData,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';

export interface IHistoryProps {
  range: THistoryRange;
  currency: string;
}

export interface IHistoryFilterState {
  currency: string;
  data?: IHistoryData;
  initialized: boolean;
  selectedPackageId: string;
}

export interface IHistoryQueryState {
  currency: string;
  data: IHistoryData;
}
