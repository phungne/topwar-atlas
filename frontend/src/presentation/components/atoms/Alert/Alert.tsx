import type { IAlertProps } from './Alert.types';
import { mergeClass } from '../../../utils/MergeClass/mergeClass';

const variants = {
  error: 'border-red-200 bg-red-50 text-red-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  info: 'border-sky-200 bg-sky-50 text-sky-950',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
};

export const Alert = ({ children, variant, action }: IAlertProps) => (
  <div
    role={variant === 'error' ? 'alert' : 'status'}
    className={mergeClass(
      'flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm',
      variants[variant],
    )}
  >
    <div>{children}</div>
    {action}
  </div>
);
