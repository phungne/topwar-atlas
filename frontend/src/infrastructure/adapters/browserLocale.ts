export const locales = ['vi-VN', 'en-US'] as const;
import type { TLocale } from './browserLocale.types';
export type { TLocale } from './browserLocale.types';
const preferenceKey = 'topup-atlas.locale';

export const initialLocale = (): TLocale => {
  try {
    return localStorage.getItem(preferenceKey) === 'en-US' ? 'en-US' : 'vi-VN';
  } catch {
    return 'vi-VN';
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
