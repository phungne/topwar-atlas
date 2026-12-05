import type { Locale } from '../presentation/i18n';

const preferenceKey = 'topup-atlas.locale';

export function initialLocale(): Locale {
  try { return localStorage.getItem(preferenceKey) === 'en-US' ? 'en-US' : 'vi-VN'; }
  catch { return 'vi-VN'; }
}

export function saveLocale(locale: Locale): void {
  try { localStorage.setItem(preferenceKey, locale); }
  catch { /* Locale still applies for the current visit. */ }
}
