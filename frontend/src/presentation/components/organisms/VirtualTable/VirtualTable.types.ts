import type { ReactNode } from 'react';

export interface IVirtualTableProps<T> {
  rows: T[];
  headers: string[];
  renderRow: (row: T) => ReactNode;
  getRowKey: (row: T) => string | number;
  getRowClassName?: (row: T) => string | undefined;
  label: string;
  maxHeight?: number;
}
