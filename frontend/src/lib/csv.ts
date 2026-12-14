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
 * Serializes headers and rows into a UTF-8 BOM CSV string for clean Excel compatibility.
 */
export function buildCSV(headers: string[], rows: CSVCell[][]): string {
  const lines = [
    headers.map(escapeCSVCell).join(','),
    ...rows.map((row) => row.map(escapeCSVCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadCSV(filename: string, headers: string[], rows: CSVCell[][]): void {
  const csv = buildCSV(headers, rows);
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
