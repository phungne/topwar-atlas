import i18next, { type i18n } from 'i18next';
import HttpBackend from 'i18next-http-backend';
import { initReactI18next } from 'react-i18next';
import type { TLocale } from '../../adapters/browserLocale';
import type {
  IInitialLocaleResult,
  ILocaleClient,
} from './InitializeI18n.types';

let initialLocaleLoadFailed = false;

export const switchLocaleAtomically = async (
  client: ILocaleClient,
  locale: TLocale,
): Promise<void> => {
  const previous: TLocale = client.language.startsWith('en')
    ? 'en-US'
    : 'vi-VN';
  try {
    await client.loadLanguages(locale);
    if (!client.hasResourceBundle(locale, 'translation'))
      throw new Error('Locale resource unavailable');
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
    await client.changeLanguage('vi-VN');
    return { locale: 'vi-VN', failed: true };
  }
};

export const initializeI18n = async (
  preferredLocale: TLocale,
): Promise<i18n> => {
  await i18next
    .use(HttpBackend)
    .use(initReactI18next)
    .init({
      lng: 'vi-VN',
      fallbackLng: 'vi-VN',
      supportedLngs: ['vi-VN', 'en-US'],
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
