import type { TLocale } from '../Locale/Locale.types';

export interface ILocaleClient {
  language: string;
  loadLanguages: (locale: TLocale) => Promise<void>;
  hasResourceBundle: (locale: TLocale, namespace: string) => boolean;
  changeLanguage: (locale: TLocale) => Promise<unknown>;
}

export interface IInitialLocaleResult {
  locale: TLocale;
  failed: boolean;
}
