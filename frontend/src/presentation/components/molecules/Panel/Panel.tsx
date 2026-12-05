import { mergeClass } from '../../../utils/MergeClass/mergeClass';
import type { IPanelProps } from './Panel.types';

export const Panel = ({ children, className = '' }: IPanelProps) => (
  <section className={mergeClass('dashboard-panel', className)}>
    {children}
  </section>
);
