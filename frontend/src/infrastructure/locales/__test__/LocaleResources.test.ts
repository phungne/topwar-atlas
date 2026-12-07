import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SUPPORTED_LOCALES } from '../Locale/Locale.constants';
import type { TLocale } from '../Locale/Locale.types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const loadResource = (locale: TLocale): Record<string, unknown> => {
  const contents = readFileSync(
    resolve('public', 'locales', locale, 'translation.json'),
    'utf8',
  );
  const resource: unknown = JSON.parse(contents);

  if (!isRecord(resource)) {
    throw new Error(`Invalid locale resource: ${locale}`);
  }

  return resource;
};

describe('locale resources', () => {
  it('keeps all supported locales complete and non-empty', () => {
    const resources = SUPPORTED_LOCALES.map(loadResource);
    const expectedKeys = Object.keys(resources[0] ?? {}).sort();

    expect(expectedKeys).toHaveLength(102);

    for (const resource of resources) {
      expect(Object.keys(resource).sort()).toEqual(expectedKeys);
      expect(
        Object.values(resource).every(
          (value) => typeof value === 'string' && value.trim().length > 0,
        ),
      ).toBe(true);
    }
  });
});
