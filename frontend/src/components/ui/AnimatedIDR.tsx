import { useEffect, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';

interface AnimatedIDRProps {
  value: number;
  showPlus?: boolean;
  className?: string;
}

/**
 * Fintech rolling-digit odometer animation powered by @number-flow/react.
 * Paints 0 briefly on first mount so digits visibly roll into place right after data loads,
 * then rolls smoothly with zero delay whenever the value updates.
 */
export function AnimatedIDR({ value, showPlus = false, className = '' }: AnimatedIDRProps) {
  const [displayValue, setDisplayValue] = useState<number>(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    const target = Number.isFinite(value) ? Math.round(value) : 0;

    if (!mountedRef.current) {
      mountedRef.current = true;
      const timer = window.setTimeout(() => {
        setDisplayValue(target);
      }, 40);
      return () => window.clearTimeout(timer);
    }

    setDisplayValue(target);
  }, [value]);

  return (
    <NumberFlow
      value={displayValue}
      locales="id-ID"
      format={{
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
        signDisplay: showPlus ? 'exceptZero' : 'auto',
      }}
      transformTiming={{ duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      spinTiming={{ duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      opacityTiming={{ duration: 300, easing: 'ease-out' }}
      respectMotionPreference
      className={`tabular-nums ${className}`}
    />
  );
}
