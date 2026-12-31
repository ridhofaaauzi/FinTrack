import { describe, expect, it } from 'vitest';
import { computeOvertimeByMode, computePP35HourlyRate } from './overtime';

describe('overtime calculations (Flat & PP 35/2021)', () => {
  it('computes 1/173 hourly rate from daily rate and target work days', () => {
    // 220,000 * 22 = 4,840,000 / 173 = 27,976.87 -> 27,977
    expect(computePP35HourlyRate(220_000, 22)).toBe(27_977);
    expect(computePP35HourlyRate(0, 22)).toBe(0);
  });

  it('computes flat overtime rate', () => {
    const res = computeOvertimeByMode(3, 30_000, 'flat');
    expect(res.effectiveHours).toBe(3);
    expect(res.amount).toBe(90_000);
  });

  it('computes workday PP 35/2021 (1.5x first hour, 2x subsequent)', () => {
    // 3 hours -> 1.5 + 2 + 2 = 5.5x
    const res = computeOvertimeByMode(3, 30_000, 'workday_pp35');
    expect(res.effectiveHours).toBe(5.5);
    expect(res.amount).toBe(165_000);
  });

  it('computes holiday PP 35/2021 (2x for 1-8h, 3x for 9h, 4x for 10h+)', () => {
    // 10 hours -> 8*2 (16) + 1*3 (3) + 1*4 (4) = 23x
    const res = computeOvertimeByMode(10, 25_000, 'holiday_pp35');
    expect(res.effectiveHours).toBe(23);
    expect(res.amount).toBe(575_000);
  });
});
