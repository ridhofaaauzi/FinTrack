import { describe, expect, it } from 'vitest';
import { buildCSV, buildCSVRows, escapeCSVCell, formatIDRForCSV } from './csv';

describe('csv export utilities', () => {
  it('escapes delimiters, quotes, and newlines per RFC-4180', () => {
    expect(escapeCSVCell('Kopi; "Susu"')).toBe('"Kopi; ""Susu"""');
    expect(escapeCSVCell('Baris 1\nBaris 2')).toBe('"Baris 1\nBaris 2"');
  });

  it('neutralizes spreadsheet formula injection on string cells', () => {
    expect(escapeCSVCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(escapeCSVCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCSVCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
    // Numeric negative values remain numeric
    expect(escapeCSVCell(-50000)).toBe('-50000');
  });

  it('formats IDR cleanly without triggering formula prefix', () => {
    expect(formatIDRForCSV(50000)).toBe('Rp 50.000');
    expect(formatIDRForCSV(-3105409)).toBe('Rp -3.105.409');
    expect(escapeCSVCell(formatIDRForCSV(-3105409))).toBe('Rp -3.105.409');
  });

  it('prepends sep=; so Excel splits columns across Indonesian and English locales', () => {
    const out = buildCSV(['Tanggal', 'Nominal'], [['2026-12-14', 50000]]);
    expect(out.startsWith('sep=;\r\n')).toBe(true);
    expect(out).toContain('Tanggal;Nominal\r\n2026-12-14;50000\r\n');
  });

  it('supports structured multi-section CSV reports with banners and blank separators', () => {
    const out = buildCSVRows([
      ['FINTRACK - LAPORAN KEUANGAN'],
      [],
      ['Tanggal', 'Nominal'],
      ['2026-12-14', 75000],
    ]);
    expect(out).toContain('sep=;\r\nFINTRACK - LAPORAN KEUANGAN\r\n\r\nTanggal;Nominal\r\n2026-12-14;75000\r\n');
  });
});
