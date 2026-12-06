import type { ReactNode } from 'react';

export interface IDataTableProps<T> {
  rows: T[];
  headers: NonNullable<BASE.TStringArray>;
  renderRow: (row: T) => ReactNode;
  getRowKey: (row: T) => string | number;
  getRowClassName?: (row: T) => BASE.TOptionalString;
  label: string;
  maxHeight?: number;
}
