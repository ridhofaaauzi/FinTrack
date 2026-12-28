import { describe, expect, it } from 'vitest';
import { formatDigitsID, stripToDigits } from './CurrencyInput';

describe('CurrencyInput helpers', () => {
  it('formats raw digits with Indonesian thousand separators', () => {
    expect(formatDigitsID('')).toBe('');
    expect(formatDigitsID('0')).toBe('0');
    expect(formatDigitsID('50000')).toBe('50.000');
    expect(formatDigitsID('5340000')).toBe('5.340.000');
    expect(formatDigitsID('00150000')).toBe('150.000');
  });

  it('strips non-numeric characters cleanly', () => {
    expect(stripToDigits('Rp 1.500.000')).toBe('1500000');
    expect(stripToDigits('abc')).toBe('');
    expect(stripToDigits('000')).toBe('0');
  });
});
