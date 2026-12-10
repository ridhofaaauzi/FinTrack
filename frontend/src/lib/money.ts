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
