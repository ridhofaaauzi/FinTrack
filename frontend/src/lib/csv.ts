export type CSVCell = string | number | boolean | null | undefined;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes spreadsheet formula injection (CWE-1236).
 */
export function escapeCSVCell(value: CSVCell): string {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);

  // Guard string cells that could be interpreted as formulas in Excel / Sheets.
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Serializes arbitrary rows (supporting title banners, metadata blocks, and multi-table sections)
 * into a UTF-8 BOM CSV string for clean Excel & Google Sheets compatibility.
 */
export function buildCSVRows(rows: CSVCell[][]): string {
  const lines = rows.map((row) => row.map(escapeCSVCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Serializes headers and rows into a UTF-8 BOM CSV string.
 */
export function buildCSV(headers: string[], rows: CSVCell[][]): string {
  return buildCSVRows([headers, ...rows]);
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
