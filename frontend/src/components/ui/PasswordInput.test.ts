import { describe, expect, it } from 'vitest';
import { evaluatePasswordStrength } from './PasswordInput';

describe('evaluatePasswordStrength', () => {
  it('returns empty score 0 for blank password', () => {
    expect(evaluatePasswordStrength('').score).toBe(0);
  });

  it('rates short passwords as weak (score 1)', () => {
    expect(evaluatePasswordStrength('abc123').score).toBe(1);
    expect(evaluatePasswordStrength('abc123').label).toBe('Lemah');
  });

  it('rates mixed long passwords with symbol as strong (score 4)', () => {
    const result = evaluatePasswordStrength('FinTrack#2026');
    expect(result.score).toBe(4);
    expect(result.label).toBe('Kuat');
  });
});
