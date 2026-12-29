const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

/**
 * Formats integer IDR values returned by the API.
 * All authoritative budget math is performed on the backend using integer IDR.
 */
export function formatIDR(amount: number): string {
  return idrFormatter.format(amount);
}

/**
 * Compact Indonesian Rupiah label for chart axes and donut centers
 * (e.g. 3400000 -> "Rp 3,4 jt", 250000 -> "Rp 250 rb").
 */
export function formatCompactIDR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);

  const fmt = (val: number) => {
    const rounded = Math.round(val * 10) / 10;
    return Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(1).replace('.', ',');
  };

  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${fmt(abs / 1_000_000_000)} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${fmt(abs / 1_000_000)} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${fmt(abs / 1_000)} rb`;
  }
  return `${sign}Rp ${Math.round(abs)}`;
}
