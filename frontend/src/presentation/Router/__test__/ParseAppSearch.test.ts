import { describe, expect, it } from 'vitest';

import { HISTORY_RANGES } from '../../../domain/constants/routing';
import { parseAppSearch } from '../ParseAppSearch/ParseAppSearch';
import {
  APP_VIEWS,
  DEFAULT_CURRENCY,
  DEFAULT_RANGE,
} from '../Router/Router.constants';

describe('presentation route search validation', () => {
  it('preserves valid legacy query views and history state', () => {
    expect(
      parseAppSearch({
        view: APP_VIEWS.HISTORY,
        range: HISTORY_RANGES[2],
        currency: 'EUR',
      }),
    ).toEqual({
      view: APP_VIEWS.HISTORY,
      range: HISTORY_RANGES[2],
      currency: 'EUR',
    });
  });

  it('falls back safely for malformed route state', () => {
    expect(
      parseAppSearch({ view: 'unknown', range: 'forever', currency: 'usd' }),
    ).toEqual({
      view: APP_VIEWS.COMPARE,
      range: DEFAULT_RANGE,
      currency: DEFAULT_CURRENCY,
    });
  });

  it('falls back for unsupported uppercase currencies', () => {
    expect(
      parseAppSearch({
        view: APP_VIEWS.HISTORY,
        range: HISTORY_RANGES[1],
        currency: 'ZZZ',
      }),
    ).toEqual({
      view: APP_VIEWS.HISTORY,
      range: HISTORY_RANGES[1],
      currency: DEFAULT_CURRENCY,
    });
  });
});
