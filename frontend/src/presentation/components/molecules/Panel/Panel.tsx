import type { IPanelProps } from './Panel.types';
import { mergeClass } from '../../../utils/MergeClass/mergeClass';

export const Panel = ({ children, className = '' }: IPanelProps) => (
  <section
    className={mergeClass(
      'rounded-xl border border-slate-200 bg-white shadow-sm',
      className,
    )}
  >
    {children}
  </section>
);
