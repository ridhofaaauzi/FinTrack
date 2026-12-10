import { describe, expect, it } from 'vitest';
import { formatIDR } from './money';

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
