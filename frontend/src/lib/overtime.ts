export type OvertimeFormulaMode = 'flat' | 'workday_pp35' | 'holiday_pp35';

/**
 * Computes base hourly wage per PP No. 35 Tahun 2021 (1/173 * monthly wage).
 */
export function computePP35HourlyRate(dailyRate: number, targetWorkDays: number): number {
  if (dailyRate <= 0 || targetWorkDays <= 0) return 0;
  return Math.round((dailyRate * targetWorkDays) / 173);
}

/**
 * Computes overtime pay in IDR based on the selected company formula:
 * - flat: hours * hourlyRate
 * - workday_pp35: 1.5x for first hour, 2x for subsequent hours
 * - holiday_pp35: 2x for hours 1..8, 3x for hour 9, 4x for hour 10+
 */
export function computeOvertimeByMode(
  hours: number,
  hourlyRate: number,
  mode: OvertimeFormulaMode,
): { amount: number; effectiveHours: number } {
  if (!Number.isFinite(hours) || hours <= 0 || hourlyRate <= 0) {
    return { amount: 0, effectiveHours: 0 };
  }

  let effectiveHours = 0;
  if (mode === 'flat') {
    effectiveHours = hours;
  } else if (mode === 'workday_pp35') {
    const firstHour = Math.min(hours, 1);
    const rest = Math.max(0, hours - 1);
    effectiveHours = firstHour * 1.5 + rest * 2;
  } else {
    const tier1 = Math.min(hours, 8);
    const tier2 = Math.min(Math.max(0, hours - 8), 1);
    const tier3 = Math.max(0, hours - 9);
    effectiveHours = tier1 * 2 + tier2 * 3 + tier3 * 4;
  }

  return {
    amount: Math.round(effectiveHours * hourlyRate),
    effectiveHours: Math.round(effectiveHours * 100) / 100,
  };
}
