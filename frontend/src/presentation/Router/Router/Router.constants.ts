import { HISTORY_WINDOW } from '../../../domain/constants/routing';

export const APP_VIEWS = {
  COMPARE: 'compare',
  HISTORY: 'history',
  ADMIN: 'admin',
} as const;

export const DEFAULT_CURRENCY = 'UAH';
export const DEFAULT_RANGE = HISTORY_WINDOW;
