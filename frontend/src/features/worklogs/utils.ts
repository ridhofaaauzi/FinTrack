export const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface RangeDateItem {
  iso: string;
  day: number;
  monthShort: string;
  dayName: string;
  dow: number;
}

export function listDatesInRange(startISO: string, endISO: string, isEn = false): RangeDateItem[] {
  const result: RangeDateItem[] = [];
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return result;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  const days = isEn ? DAYS_EN : DAYS_ID;
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (cur <= end && result.length < 35) {
    const y = cur.getUTCFullYear();
    const mIdx = cur.getUTCMonth();
    const m = String(mIdx + 1).padStart(2, '0');
    const d = cur.getUTCDate();
    const dow = cur.getUTCDay();
    result.push({
      iso: `${y}-${m}-${String(d).padStart(2, '0')}`,
      day: d,
      monthShort: months[mIdx] ?? '',
      dayName: days[dow] ?? '',
      dow,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

export function formatDateLocale(iso: string, isEn = false): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || Number.isNaN(d)) return iso;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  return `${d} ${months[m]} ${parts[0]}`;
}

export function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatYearMonthLabel(ym: string, isEn = false): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  return `${months[m - 1]} ${y}`;
}

export function getMonthDateBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return { start: `${ym}-01`, end: `${ym}-28` };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function formatShortRangeLabel(startISO: string, endISO: string, isEn = false): string {
  const sp = startISO.split('-');
  const ep = endISO.split('-');
  if (sp.length !== 3 || ep.length !== 3) return `${startISO} - ${endISO}`;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  const sm = months[Number(sp[1]) - 1] ?? sp[1];
  const em = months[Number(ep[1]) - 1] ?? ep[1];
  const sd = Number(sp[2]);
  const ed = Number(ep[2]);
  if (sp[0] === ep[0] && sp[1] === ep[1]) {
    return `${sd}–${ed} ${sm}`;
  }
  return `${sd} ${sm} – ${ed} ${em}`;
}

export function buildCalendarCells(ym: string): Array<{ iso: string; day: number; inMonth: boolean }> {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return [];
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sun
  const daysInCurr = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

  const prevYM = shiftYearMonth(ym, -1);
  for (let i = firstDow - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    cells.push({ iso: `${prevYM}-${String(d).padStart(2, '0')}`, day: d, inMonth: false });
  }
  for (let d = 1; d <= daysInCurr; d++) {
    cells.push({ iso: `${ym}-${String(d).padStart(2, '0')}`, day: d, inMonth: true });
  }
  const nextYM = shiftYearMonth(ym, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ iso: `${nextYM}-${String(nextDay).padStart(2, '0')}`, day: nextDay, inMonth: false });
    nextDay++;
  }
  return cells;
}

export function formatOvertimeDuration(minutes: number, hrUnit = 'jam', minUnit = 'mnt'): string {
  if (minutes <= 0) return `0 ${hrUnit}`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hrs} ${hrUnit}`;
  if (hrs === 0) return `${mins} ${minUnit}`;
  return `${hrs} ${hrUnit} ${mins} ${minUnit}`;
}
