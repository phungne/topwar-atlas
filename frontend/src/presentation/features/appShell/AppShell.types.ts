import type { HistoryRange } from '../../../application/Topup/Topup';
import type { TLocale } from '../../../infrastructure/adapters/browserLocale';
import type { TAppView } from '../../Router/ParseAppSearch/ParseAppSearch.types';

export interface IAppShellProps {
  view: TAppView;
  range: HistoryRange;
  currency: string;
  onLocale: (locale: TLocale) => Promise<void>;
}
