import type { GOLD_ROW_REASONS } from './Gold.constants';

export type TGoldRowReason =
  (typeof GOLD_ROW_REASONS)[keyof typeof GOLD_ROW_REASONS];
