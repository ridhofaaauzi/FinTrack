import { describe, expect, it } from 'vitest';
import { formatCompactIDR, formatIDR } from './money';

describe('formatIDR', () => {
  it('formats positive IDR amounts without decimals', () => {
    const formatted = formatIDR(6500000);
    expect(formatted).toContain('6.500.000');
    expect(formatted).toContain('Rp');
  });

  it('formats zero and negative IDR amounts', () => {
    expect(formatIDR(0)).toContain('0');
    expect(formatIDR(-250000)).toContain('250.000');
  });
});

describe('formatCompactIDR', () => {
  it('formats thousands, millions, and billions cleanly in Indonesian', () => {
    expect(formatCompactIDR(0)).toBe('Rp 0');
    expect(formatCompactIDR(500000)).toBe('Rp 500 rb');
    expect(formatCompactIDR(3400000)).toBe('Rp 3,4 jt');
    expect(formatCompactIDR(-1200000)).toBe('-Rp 1,2 jt');
    expect(formatCompactIDR(2000000000)).toBe('Rp 2 M');
  });
});
