import type { HistoryRange } from '../../../application/Topup/Topup.types';
import type { APP_VIEWS } from '../Router/Router.constants';

export type TAppView = (typeof APP_VIEWS)[keyof typeof APP_VIEWS];

export interface IAppSearch {
  view: TAppView;
  range: HistoryRange;
  currency: string;
}
