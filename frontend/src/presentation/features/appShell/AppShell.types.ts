import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import type { TLocale } from '../../../infrastructure/locales/Locale/Locale.types';
import type { TAppView } from '../../Router/ParseAppSearch/ParseAppSearch.types';

export type TAppShellView = TAppView | 'gold' | 'emoji';

export interface IAppShellProps {
  view: TAppShellView;
  range: THistoryRange;
  currency: string;
  onLocale: (locale: TLocale) => Promise<void>;
}
