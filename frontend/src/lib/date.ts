const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO calendar date string (YYYY-MM-DD) into a readable localized label,
 * e.g. "1 Des 2026" (id) or "Dec 1, 2026" (en).
 */
export function formatDisplayDate(iso: string, lang: string = 'id'): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return iso;
  if (lang === 'en') {
    return `${MONTHS_EN[monthIdx]} ${day}, ${year}`;
  }
  return `${day} ${MONTHS_ID[monthIdx]} ${year}`;
}

/**
 * Returns today's local calendar date formatted as YYYY-MM-DD.
 */
export function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
