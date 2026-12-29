import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  key: '' | 'weak' | 'fair' | 'good' | 'strong';
  barColor: string;
  textColor: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: '', key: '', barColor: 'bg-slate-200', textColor: 'text-slate-500' };
  }

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  if (password.length < 8 || points <= 1) {
    return { score: 1, label: 'Lemah', key: 'weak', barColor: 'bg-rose-500', textColor: 'text-rose-600' };
  }
  if (points === 2) {
    return { score: 2, label: 'Cukup', key: 'fair', barColor: 'bg-amber-500', textColor: 'text-amber-600' };
  }
  if (points === 3) {
    return { score: 3, label: 'Bagus', key: 'good', barColor: 'bg-teal-500', textColor: 'text-teal-700' };
  }
  return { score: 4, label: 'Kuat', key: 'strong', barColor: 'bg-emerald-600', textColor: 'text-emerald-700' };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { t } = useTranslation();
  if (!password) return null;
  const strength = evaluatePasswordStrength(password);

  return (
    <div className="mt-2 space-y-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((level) => (
          <div
            key={level}
            className={`h-1.5 rounded-full transition-colors ${
              level <= strength.score ? strength.barColor : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
      <p className={`text-[11px] font-medium ${strength.textColor}`}>
        {t('auth.strength.label')}: {strength.key ? t(`auth.strength.${strength.key}`) : strength.label}
      </p>
    </div>
  );
}

/**
 * Accessible password input with show/hide visibility toggle.
 * Compatible with both controlled inputs and react-hook-form refs.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className = '', wrapperClassName = 'mt-1', ...rest }, ref) {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);

    return (
      <div className={`relative ${wrapperClassName}`}>
        <input
          ref={ref}
          {...rest}
          type={visible ? 'text' : 'password'}
          className={`pr-10 ${className}`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? t('common.hidePassword') : t('common.showPassword')}
          aria-pressed={visible}
          title={visible ? t('common.hidePassword') : t('common.showPassword')}
          className="absolute inset-y-0 right-0 flex items-center rounded-r-xl px-3 text-slate-400 transition hover:text-slate-600 focus:text-emerald-600 focus:outline-none"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  },
);
