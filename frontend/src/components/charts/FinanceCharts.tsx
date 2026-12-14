import { formatIDR } from '@/lib/money';
import type { CategoryBreakdownItem } from '@/types/api';

const PALETTE = [
  '#059669', // emerald-600
  '#0284c7', // sky-600
  '#d97706', // amber-600
  '#e11d48', // rose-600
  '#7c3aed', // violet-600
  '#0d9488', // teal-600
  '#ea580c', // orange-600
  '#475569', // slate-600
];

export function CategoryDonutChart({ items }: { items: CategoryBreakdownItem[] }) {
  const total = items.reduce((acc, item) => acc + item.total_amount, 0);
  if (items.length === 0 || total <= 0) {
    return <p className="mt-4 text-sm text-slate-500">Belum ada pengeluaran untuk ditampilkan.</p>;
  }

  const radius = 56;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;
  const slices = items.map((item, idx) => {
    const fraction = item.total_amount / total;
    const dashLength = fraction * circumference;
    const dashOffset = -cumulativePercent * circumference;
    cumulativePercent += fraction;
    return {
      ...item,
      color: PALETTE[idx % PALETTE.length],
      percent: Math.round(fraction * 100),
      dashArray: `${dashLength} ${circumference - dashLength}`,
      dashOffset,
    };
  });

  return (
    <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" role="img" aria-label="Grafik pengeluaran per kategori">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#f1f5f9" strokeWidth={strokeWidth} />
          {slices.map((s, idx) => (
            <circle
              key={s.category_id ?? idx}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={s.color}
              strokeWidth={strokeWidth}
              strokeDasharray={s.dashArray}
              strokeDashoffset={s.dashOffset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Total</span>
          <span className="mt-0.5 text-xs font-bold text-slate-900">{formatIDR(total)}</span>
        </div>
      </div>

      <ul className="w-full flex-1 space-y-2.5">
        {slices.map((s, idx) => (
          <li key={s.category_id ?? idx} className="flex items-center justify-between gap-2 text-sm">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="truncate font-medium text-slate-700">{s.category_name}</span>
              <span className="text-xs text-slate-400">({s.percent}%)</span>
            </div>
            <span className="shrink-0 font-semibold text-slate-900">{formatIDR(s.total_amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface TrendPoint {
  date: string;
  total_income: number;
  total_expenses: number;
  net_cash_flow: number;
}

export function CashFlowBarChart({ points }: { points: TrendPoint[] }) {
  if (points.length === 0) {
    return <p className="mt-4 text-sm text-slate-500">Belum ada data tren pada rentang ini.</p>;
  }

  // Show up to the latest 14 data points for clean visual readability
  const visible = points.slice(-14);
  const maxVal = Math.max(1, ...visible.flatMap((p) => [p.total_income, p.total_expenses]));

  return (
    <div className="mt-4">
      <div className="mb-3 flex items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Pemasukan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Pengeluaran
        </span>
      </div>

      <div className="flex h-44 items-end gap-2 overflow-x-auto border-b border-slate-200 pb-2 pt-4">
        {visible.map((pt) => {
          const incH = Math.max(pt.total_income > 0 ? 4 : 0, Math.round((pt.total_income / maxVal) * 100));
          const expH = Math.max(pt.total_expenses > 0 ? 4 : 0, Math.round((pt.total_expenses / maxVal) * 100));
          const label = pt.date.slice(5); // MM-DD
          return (
            <div key={pt.date} className="group flex min-w-[34px] flex-1 flex-col items-center gap-1.5">
              <div className="flex h-32 w-full items-end justify-center gap-1">
                <div
                  title={`Masuk (${pt.date}): ${formatIDR(pt.total_income)}`}
                  className="w-3 rounded-t-sm bg-emerald-500 transition-opacity group-hover:opacity-80"
                  style={{ height: `${incH}%` }}
                />
                <div
                  title={`Keluar (${pt.date}): ${formatIDR(pt.total_expenses)}`}
                  className="w-3 rounded-t-sm bg-rose-500 transition-opacity group-hover:opacity-80"
                  style={{ height: `${expH}%` }}
                />
              </div>
              <span className="text-[10px] font-medium text-slate-500">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
