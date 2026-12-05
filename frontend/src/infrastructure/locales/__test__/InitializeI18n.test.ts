import { describe, expect, it, vi } from 'vitest';
import {
  resolveInitialLocaleAtomically,
  switchLocaleAtomically,
} from '../InitializeI18n/InitializeI18n';

const localeClient = (available: boolean) => {
  const client = {
    active: 'vi-VN',
    get language() {
      return client.active;
    },
    loadLanguages: vi.fn().mockResolvedValue(undefined),
    hasResourceBundle: vi.fn().mockReturnValue(available),
    changeLanguage: vi.fn(async (locale: string) => {
      client.active = locale;
    }),
  };
  return client;
};

describe('atomic locale loading', () => {
  it('rolls back a failed switch without retaining the requested locale', async () => {
    const client = localeClient(false);
    await expect(switchLocaleAtomically(client, 'en-US')).rejects.toThrow(
      'Locale resource unavailable',
    );
    expect(client.active).toBe('vi-VN');
    expect(client.changeLanguage).toHaveBeenLastCalledWith('vi-VN');
  });

  it('falls back to Vietnamese when the persisted startup locale is unavailable', async () => {
    const client = localeClient(false);
    expect(await resolveInitialLocaleAtomically(client, 'en-US')).toEqual({
      locale: 'vi-VN',
      failed: true,
    });
    expect(client.active).toBe('vi-VN');
  });
});
