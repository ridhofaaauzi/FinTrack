import { describe, expect, it } from 'vitest';
import { buildCSV, escapeCSVCell } from './csv';

describe('csv export utilities', () => {
  it('escapes commas, quotes, and newlines per RFC-4180', () => {
    expect(escapeCSVCell('Kopi, "Susu"')).toBe('"Kopi, ""Susu"""');
    expect(escapeCSVCell('Baris 1\nBaris 2')).toBe('"Baris 1\nBaris 2"');
  });

  it('neutralizes spreadsheet formula injection on string cells', () => {
    expect(escapeCSVCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(escapeCSVCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCSVCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
    // Numeric negative values remain numeric
    expect(escapeCSVCell(-50000)).toBe('-50000');
  });

  it('prefixes UTF-8 BOM for Excel compatibility', () => {
    const out = buildCSV(['Tanggal', 'Nominal'], [['2026-12-14', 50000]]);
    expect(out.startsWith('\uFEFF')).toBe(true);
    expect(out).toContain('Tanggal,Nominal\r\n2026-12-14,50000\r\n');
  });
});
