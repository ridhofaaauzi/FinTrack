import type { WorkDaysSchedule } from '@/types/api';

export interface NationalHoliday {
  date: string; // YYYY-MM-DD
  nameId: string;
  nameEn: string;
}

/**
 * Indonesian National Holidays (Hari Libur Nasional Indonesia) for 2026–2027.
 * Used as an optional 1-click suggestion on the Work Days & Overtime page so users
 * can mark holidays that apply to their workplace and auto-adjust target work days.
 */
export const INDONESIA_HOLIDAYS: NationalHoliday[] = [
  // 2026
  { date: '2026-01-01', nameId: 'Tahun Baru Masehi', nameEn: "New Year's Day" },
  { date: '2026-01-16', nameId: "Isra Mi'raj Nabi Muhammad SAW", nameEn: "Isra Mi'raj" },
  { date: '2026-02-17', nameId: 'Tahun Baru Imlek', nameEn: 'Chinese New Year' },
  { date: '2026-03-19', nameId: 'Hari Suci Nyepi', nameEn: 'Nyepi Day of Silence' },
  { date: '2026-03-21', nameId: 'Hari Raya Idul Fitri 1447 H', nameEn: 'Eid al-Fitr' },
  { date: '2026-03-22', nameId: 'Hari Raya Idul Fitri 1447 H', nameEn: 'Eid al-Fitr (Day 2)' },
  { date: '2026-04-03', nameId: 'Wafat Yesus Kristus', nameEn: 'Good Friday' },
  { date: '2026-04-05', nameId: 'Hari Kebangkitan Yesus Kristus', nameEn: 'Easter Sunday' },
  { date: '2026-05-01', nameId: 'Hari Buruh Internasional', nameEn: 'International Labor Day' },
  { date: '2026-05-14', nameId: 'Kenaikan Yesus Kristus', nameEn: 'Ascension Day' },
  { date: '2026-05-27', nameId: 'Hari Raya Idul Adha 1447 H', nameEn: 'Eid al-Adha' },
  { date: '2026-05-31', nameId: 'Hari Raya Waisak', nameEn: 'Vesak Day' },
  { date: '2026-06-01', nameId: 'Hari Lahir Pancasila', nameEn: 'Pancasila Day' },
  { date: '2026-06-16', nameId: 'Tahun Baru Islam 1448 H', nameEn: 'Islamic New Year' },
  { date: '2026-08-17', nameId: 'Hari Kemerdekaan RI', nameEn: 'Independence Day' },
  { date: '2026-08-25', nameId: 'Maulid Nabi Muhammad SAW', nameEn: "Prophet's Birthday" },
  { date: '2026-12-25', nameId: 'Hari Raya Natal', nameEn: 'Christmas Day' },

  // 2027
  { date: '2027-01-01', nameId: 'Tahun Baru Masehi', nameEn: "New Year's Day" },
  { date: '2027-01-05', nameId: "Isra Mi'raj Nabi Muhammad SAW", nameEn: "Isra Mi'raj" },
  { date: '2027-02-06', nameId: 'Tahun Baru Imlek', nameEn: 'Chinese New Year' },
  { date: '2027-03-09', nameId: 'Hari Suci Nyepi', nameEn: 'Nyepi Day of Silence' },
  { date: '2027-03-10', nameId: 'Hari Raya Idul Fitri 1448 H', nameEn: 'Eid al-Fitr' },
  { date: '2027-03-11', nameId: 'Hari Raya Idul Fitri 1448 H', nameEn: 'Eid al-Fitr (Day 2)' },
  { date: '2027-03-26', nameId: 'Wafat Yesus Kristus', nameEn: 'Good Friday' },
  { date: '2027-03-28', nameId: 'Hari Kebangkitan Yesus Kristus', nameEn: 'Easter Sunday' },
  { date: '2027-05-01', nameId: 'Hari Buruh Internasional', nameEn: 'International Labor Day' },
  { date: '2027-05-06', nameId: 'Kenaikan Yesus Kristus', nameEn: 'Ascension Day' },
  { date: '2027-05-17', nameId: 'Hari Raya Idul Adha 1448 H', nameEn: 'Eid al-Adha' },
  { date: '2027-05-20', nameId: 'Hari Raya Waisak', nameEn: 'Vesak Day' },
  { date: '2027-06-01', nameId: 'Hari Lahir Pancasila', nameEn: 'Pancasila Day' },
  { date: '2027-06-06', nameId: 'Tahun Baru Islam 1449 H', nameEn: 'Islamic New Year' },
  { date: '2027-08-15', nameId: 'Maulid Nabi Muhammad SAW', nameEn: "Prophet's Birthday" },
  { date: '2027-08-17', nameId: 'Hari Kemerdekaan RI', nameEn: 'Independence Day' },
  { date: '2027-12-25', nameId: 'Hari Raya Natal', nameEn: 'Christmas Day' },
];

export function isScheduledWorkdayISO(iso: string, schedule: WorkDaysSchedule = 'mon_fri'): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return false;
  const wd = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
  if (schedule === 'mon_sat') return wd >= 1 && wd <= 6;
  if (schedule === 'manual') return wd >= 1 && wd <= 5;
  return wd >= 1 && wd <= 5;
}

export function getHolidaysInRange(
  startISO: string,
  endISO: string,
  schedule: WorkDaysSchedule = 'mon_fri',
): NationalHoliday[] {
  return INDONESIA_HOLIDAYS.filter(
    (h) => h.date >= startISO && h.date <= endISO && isScheduledWorkdayISO(h.date, schedule),
  );
}
