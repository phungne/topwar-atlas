import { useTranslation } from 'react-i18next';

import { HISTORY_RANGES } from '../../../domain/constants/routing';
import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import { saveLocale } from '../../../infrastructure/adapters/browserLocale';
import { resolveLocale } from '../../../infrastructure/locales/Locale/Locale';
import type { TLocale } from '../../../infrastructure/locales/Locale/Locale.types';
import type { TRangeLabelKey } from './useLocale.types';

const rangeKeys: Record<THistoryRange, TRangeLabelKey> = {
  [HISTORY_RANGES[0]]: 'today',
  '3d': 'threeDays',
  '1w': 'week',
  '1m': 'month',
};

export const useLocale = () => {
  const { t, i18n } = useTranslation();
  const locale = resolveLocale(i18n.language);

  return {
    t,
    locale,
    persistLocale: (next: TLocale) => {
      saveLocale(next);
    },
    money: new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'VND',
    }),
    number: new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }),
    percent: new Intl.NumberFormat(locale, {
      style: 'percent',
      signDisplay: 'exceptZero',
      maximumFractionDigits: 2,
    }),
    date: new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
    chartDate: new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
    chartTickDate: new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
    rangeLabel: (range: THistoryRange) => t(rangeKeys[range]),
  };
};
