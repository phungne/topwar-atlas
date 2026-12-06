import i18next, { type i18n } from 'i18next';
import HttpBackend from 'i18next-http-backend';
import { initReactI18next } from 'react-i18next';

import { resolveLocale } from '../Locale/Locale';
import {
  DEFAULT_LOCALE,
  FALLBACK_LOCALE,
  SUPPORTED_LOCALES,
} from '../Locale/Locale.constants';
import type { TLocale } from '../Locale/Locale.types';
import type {
  IInitialLocaleResult,
  ILocaleClient,
} from './InitializeI18n.types';

let initialLocaleLoadFailed = false;

export const switchLocaleAtomically = async (
  client: ILocaleClient,
  locale: TLocale,
): Promise<void> => {
  const previous = resolveLocale(client.language);

  try {
    await client.loadLanguages(locale);

    if (!client.hasResourceBundle(locale, 'translation')) {
      throw new Error('Locale resource unavailable');
    }

    await client.changeLanguage(locale);
  } catch (error) {
    await client.changeLanguage(previous);
    throw error;
  }
};

export const resolveInitialLocaleAtomically = async (
  client: ILocaleClient,
  preferredLocale: TLocale,
): Promise<IInitialLocaleResult> => {
  try {
    await switchLocaleAtomically(client, preferredLocale);

    return { locale: preferredLocale, failed: false };
  } catch {
    await client.changeLanguage(FALLBACK_LOCALE);

    return { locale: FALLBACK_LOCALE, failed: true };
  }
};

export const initializeI18n = async (
  preferredLocale: TLocale,
): Promise<i18n> => {
  await i18next
    .use(HttpBackend)
    .use(initReactI18next)
    .init({
      lng: DEFAULT_LOCALE,
      fallbackLng: FALLBACK_LOCALE,
      supportedLngs: SUPPORTED_LOCALES,
      load: 'currentOnly',
      ns: ['translation'],
      defaultNS: 'translation',
      backend: { loadPath: '/locales/{{lng}}/{{ns}}.json' },
      react: { useSuspense: true },
      interpolation: { escapeValue: false },
      returnEmptyString: false,
    });

  const result = await resolveInitialLocaleAtomically(i18next, preferredLocale);
  initialLocaleLoadFailed = result.failed;

  return i18next;
};

export const switchI18nLocale = (locale: TLocale): Promise<void> =>
  switchLocaleAtomically(i18next, locale);

export const didInitialLocaleLoadFail = (): boolean => initialLocaleLoadFailed;
