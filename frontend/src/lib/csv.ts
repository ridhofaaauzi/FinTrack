export type CSVCell = string | number | boolean | null | undefined;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const DEFAULT_DELIMITER = ';';

/**
 * Escapes a single CSV cell per RFC-4180 (for semicolon or comma delimiter)
 * and neutralizes spreadsheet formula injection (CWE-1236).
 */
export function escapeCSVCell(value: CSVCell, delimiter: string = DEFAULT_DELIMITER): string {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);

  // Guard string cells that could be interpreted as formulas in Excel / Sheets.
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }

  if (text.includes(delimiter) || /[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Formats a Rupiah amount for CSV display without leading +/- formula characters
 * (e.g., "Rp 50.000" or "Rp -50.000") so Excel never shows a leading apostrophe.
 */
export function formatIDRForCSV(amount: number): string {
  const abs = Math.abs(Math.trunc(amount));
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return amount < 0 ? `Rp -${formatted}` : `Rp ${formatted}`;
}

/**
 * Serializes arbitrary rows into an Excel-friendly semicolon-delimited CSV string.
 * Prepends `sep=;` so Microsoft Excel (both Indonesian and English locales) splits columns cleanly.
 */
export function buildCSVRows(rows: CSVCell[][], delimiter: string = DEFAULT_DELIMITER): string {
  const lines = rows.map((row) => row.map((cell) => escapeCSVCell(cell, delimiter)).join(delimiter));
  return `sep=${delimiter}\r\n${lines.join('\r\n')}\r\n`;
}

/**
 * Serializes headers and rows into an Excel-friendly CSV string.
 */
export function buildCSV(headers: string[], rows: CSVCell[][], delimiter: string = DEFAULT_DELIMITER): string {
  return buildCSVRows([headers, ...rows], delimiter);
}

export function downloadCSVRows(filename: string, rows: CSVCell[][]): void {
  const csv = buildCSVRows(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadCSV(filename: string, headers: string[], rows: CSVCell[][]): void {
  downloadCSVRows(filename, [headers, ...rows]);
}
