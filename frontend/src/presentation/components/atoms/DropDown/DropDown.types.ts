import type { ReactNode } from 'react';

export interface IDropDownProps {
  accessibleLabel?: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  label?: string;
  onValueChange: (value: string) => void;
  value: string | number;
}
