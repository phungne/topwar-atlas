import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import type { APP_VIEWS } from '../Router/Router.constants';

export type TAppView = (typeof APP_VIEWS)[keyof typeof APP_VIEWS];

export interface IAppSearch {
  view: TAppView;
  range: THistoryRange;
  currency: string;
}
