import { HISTORY_RANGES } from '../../../domain/constants/routing';

export const APP_VIEWS = {
  COMPARE: 'compare',
  HISTORY: 'history',
  ADMIN: 'admin',
} as const;

export const DEFAULT_CURRENCY = 'USD';
export const DEFAULT_RANGE = HISTORY_RANGES[0];
