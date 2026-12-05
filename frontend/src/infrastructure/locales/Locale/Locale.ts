import { ENGLISH_LOCALE, FALLBACK_LOCALE } from './Locale.constants';
import type { TLocale } from './Locale.types';

export const resolveLocale = (value: string): TLocale =>
  value.toLowerCase().startsWith('en') ? ENGLISH_LOCALE : FALLBACK_LOCALE;
