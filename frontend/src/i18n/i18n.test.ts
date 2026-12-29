import { describe, expect, it } from 'vitest';
import { en } from './locales/en';
import { id } from './locales/id';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, val]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return collectKeys(val as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe('i18n locale parity (id vs en)', () => {
  it('contains identical translation keys in Indonesian and English', () => {
    const idKeys = collectKeys(id).sort();
    const enKeys = collectKeys(en).sort();
    expect(enKeys).toEqual(idKeys);
  });
});
