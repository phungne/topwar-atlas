import { describe, expect, it, vi } from 'vitest';

import {
  resolveInitialLocaleAtomically,
  switchLocaleAtomically,
} from '../InitializeI18n/InitializeI18n';
import {
  DEFAULT_LOCALE,
  FALLBACK_LOCALE,
  SUPPORTED_LOCALES,
} from '../Locale/Locale.constants';
import type { TLocale } from '../Locale/Locale.types';

const localeClient = (available: boolean) => {
  const client = {
    active: DEFAULT_LOCALE as TLocale,
    get language() {
      return client.active;
    },
    loadLanguages: vi.fn().mockResolvedValue(undefined),
    hasResourceBundle: vi.fn().mockReturnValue(available),
    changeLanguage: vi.fn(async (locale: TLocale) => {
      client.active = locale;
    }),
  };

  return client;
};

describe('atomic locale loading', () => {
  it('rolls back a failed switch without retaining the requested locale', async () => {
    const client = localeClient(false);
    await expect(
      switchLocaleAtomically(client, SUPPORTED_LOCALES[1]),
    ).rejects.toThrow('Locale resource unavailable');
    expect(client.active).toBe(FALLBACK_LOCALE);
    expect(client.changeLanguage).toHaveBeenLastCalledWith(FALLBACK_LOCALE);
  });

  it('falls back to Vietnamese when the persisted startup locale is unavailable', async () => {
    const client = localeClient(false);
    expect(
      await resolveInitialLocaleAtomically(client, SUPPORTED_LOCALES[1]),
    ).toEqual({
      locale: FALLBACK_LOCALE,
      failed: true,
    });
    expect(client.active).toBe(FALLBACK_LOCALE);
  });
});
