import type { InputHTMLAttributes } from 'react';

interface CurrencyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: string;
  onValueChange: (rawDigits: string) => void;
}

export function formatDigitsID(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Trim leading zeros unless single "0"
  const normalized = digits.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function stripToDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

/**
 * Rupiah numeric input displaying Indonesian thousand separators (e.g. "1.500.000")
 * while keeping raw integer digit strings ("1500000") in React state.
 */
export function CurrencyInput({
  value,
  onValueChange,
  className = '',
  placeholder = '0',
  ...rest
}: CurrencyInputProps) {
  const display = formatDigitsID(value);

  return (
    <div className="relative flex items-center">
      <span className="pointer-events-none absolute left-3 text-xs font-semibold text-slate-400">
        Rp
      </span>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        value={display}
        placeholder={placeholder}
        onChange={(e) => onValueChange(stripToDigits(e.target.value))}
        className={`pl-9 ${className}`}
      />
    </div>
  );
}
