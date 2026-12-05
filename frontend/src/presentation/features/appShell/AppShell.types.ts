import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import type { TLocale } from '../../../infrastructure/adapters/browserLocale';
import type { TAppView } from '../../Router/ParseAppSearch/ParseAppSearch.types';

export interface IAppShellProps {
  view: TAppView;
  range: THistoryRange;
  currency: string;
  onLocale: (locale: TLocale) => Promise<void>;
}
