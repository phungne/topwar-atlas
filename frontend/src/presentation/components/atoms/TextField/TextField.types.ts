import type { ChangeEventHandler, ReactNode } from 'react';

export interface ITextFieldProps {
  autoComplete?: string;
  className?: string;
  disabled?: boolean;
  error?: boolean;
  helperText?: ReactNode;
  label?: string;
  accessibleLabel?: string;
  maxLength?: number;
  name?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  required?: boolean;
  startAdornment?: ReactNode;
  step?: string;
  type?: 'number' | 'password' | 'search' | 'text';
  value?: string;
}
