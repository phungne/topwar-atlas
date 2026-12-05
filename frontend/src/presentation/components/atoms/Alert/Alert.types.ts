import type { ReactNode } from 'react';

export interface IAlertProps {
  children: ReactNode;
  variant: 'error' | 'warning' | 'info' | 'success';
  action?: ReactNode;
}
