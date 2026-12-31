export const PRESET_COLOR_HEX: Record<string, string> = {
  emerald: '#10b981',
  sky: '#0ea5e9',
  violet: '#8b5cf6',
  amber: '#f59e0b',
  rose: '#f43f5e',
  slate: '#64748b',
};

export const WALLET_COLOR_STYLES: Record<string, { badge: string; dot: string; accent: string }> = {
  emerald: { badge: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500', accent: 'border-emerald-200/80' },
  sky: { badge: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500', accent: 'border-sky-200/80' },
  violet: { badge: 'bg-violet-50 text-violet-700', dot: 'bg-violet-500', accent: 'border-violet-200/80' },
  amber: { badge: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500', accent: 'border-amber-200/80' },
  rose: { badge: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500', accent: 'border-rose-200/80' },
  slate: { badge: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500', accent: 'border-slate-200/80' },
};

export const WALLET_PRESET_COLORS = ['emerald', 'sky', 'violet', 'amber', 'rose', 'slate'] as const;

export function isCustomHex(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color);
}

export function resolveWalletHex(color: string): string {
  if (isCustomHex(color)) return color;
  return PRESET_COLOR_HEX[color] ?? '#10b981';
}
