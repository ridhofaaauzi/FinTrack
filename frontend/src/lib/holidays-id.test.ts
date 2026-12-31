import { describe, expect, it } from 'vitest';
import { getHolidaysInRange, isScheduledWorkdayISO } from './holidays-id';

describe('Indonesia national holidays helper', () => {
  it('finds weekday holidays in Jan 2027 for mon_fri schedule', () => {
    const holidays = getHolidaysInRange('2027-01-01', '2027-01-31', 'mon_fri');
    expect(holidays.map((h) => h.date)).toContain('2027-01-01');
    expect(holidays.map((h) => h.date)).toContain('2027-01-05');
  });

  it('excludes Saturday holidays on mon_fri but includes them on mon_sat', () => {
    // 2027-02-06 is Saturday (Imlek)
    expect(isScheduledWorkdayISO('2027-02-06', 'mon_fri')).toBe(false);
    expect(isScheduledWorkdayISO('2027-02-06', 'mon_sat')).toBe(true);
    expect(getHolidaysInRange('2027-02-01', '2027-02-28', 'mon_fri')).toHaveLength(0);
    expect(getHolidaysInRange('2027-02-01', '2027-02-28', 'mon_sat')).toHaveLength(1);
  });
});
