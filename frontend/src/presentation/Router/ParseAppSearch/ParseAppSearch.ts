import { ranges } from '../../../application/Topup/Topup';
import { currencies } from '../../../domain/Pricing/Pricing';
import {
  APP_VIEWS,
  DEFAULT_CURRENCY,
  DEFAULT_RANGE,
} from '../Router/Router.constants';
import type { IAppSearch } from './ParseAppSearch.types';

export const parseAppSearch = (
  search: Record<string, unknown>,
): IAppSearch => ({
  view:
    search.view === APP_VIEWS.HISTORY || search.view === APP_VIEWS.ADMIN
      ? search.view
      : APP_VIEWS.COMPARE,
  range: ranges.find((range) => range === search.range) ?? DEFAULT_RANGE,
  currency:
    typeof search.currency === 'string' && currencies.includes(search.currency)
      ? search.currency
      : DEFAULT_CURRENCY,
});
