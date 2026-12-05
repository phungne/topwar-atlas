import type { IButtonProps } from './Button.types';
import { mergeClass } from '../../../utils/MergeClass/mergeClass';

export const Button = ({
  className = '',
  children,
  variant = 'primary',
  ...props
}: IButtonProps) => (
  <button
    {...props}
    className={mergeClass(
      'inline-flex min-h-10 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55',
      variant === 'primary'
        ? 'bg-teal-800 text-white hover:bg-teal-900 focus-visible:outline-teal-800'
        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:outline-teal-800',
      className,
    )}
  >
    {children}
  </button>
);
