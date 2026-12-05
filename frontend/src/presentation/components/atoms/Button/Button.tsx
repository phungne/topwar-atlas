import { mergeClass } from '../../../utils/MergeClass/mergeClass';
import type { IButtonProps } from './Button.types';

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
        ? 'dashboard-primary-button'
        : 'dashboard-secondary-button',
      className,
    )}
  >
    {children}
  </button>
);
