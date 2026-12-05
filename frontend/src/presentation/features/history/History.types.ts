import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';

export interface IHistoryProps {
  range: THistoryRange;
  currency: string;
}
