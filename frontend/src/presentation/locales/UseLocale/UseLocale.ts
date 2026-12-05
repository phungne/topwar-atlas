import { useTranslation } from 'react-i18next';
import type { THistoryRange } from '../../../domain/types/Topup/Topup.types';
import type { TLocale } from '../../../infrastructure/adapters/browserLocale';
import { saveLocale } from '../../../infrastructure/adapters/browserLocale';
import { HISTORY_RANGES } from '../../../domain/constants/routing';
import type { TRangeLabelKey } from './UseLocale.types';

const rangeKeys: Record<THistoryRange, TRangeLabelKey> = {
  [HISTORY_RANGES[0]]: 'today',
  '3d': 'threeDays',
  '1w': 'week',
  '1m': 'month',
};

export const useLocale = () => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en-US' : 'vi-VN';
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
    rangeLabel: (range: THistoryRange) => t(rangeKeys[range]),
  };
};
