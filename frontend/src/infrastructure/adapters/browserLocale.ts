import { resolveLocale } from '../locales/Locale/Locale';
import { DEFAULT_LOCALE } from '../locales/Locale/Locale.constants';
import type { TLocale } from '../locales/Locale/Locale.types';

const preferenceKey = 'topup-atlas.locale';

export const initialLocale = (): TLocale => {
  try {
    return resolveLocale(localStorage.getItem(preferenceKey) ?? '');
  } catch {
    return DEFAULT_LOCALE;
  }
};

export const saveLocale = (locale: TLocale): void => {
  try {
    localStorage.setItem(preferenceKey, locale);
  } catch {
    // The locale still applies to the current visit.
  }

  document.documentElement.lang = locale;
};
