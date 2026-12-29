import { useMemo, useState } from 'react';
import { formatCompactIDR, formatIDR } from '@/lib/money';
import type { CategoryBreakdownItem } from '@/types/api';

const PALETTE = [
  '#059669', // emerald-600
  '#0284c7', // sky-600
  '#f59e0b', // amber-500
  '#f43f5e', // rose-500
  '#8b5cf6', // violet-500
  '#0d9488', // teal-600
  '#f97316', // orange-500
  '#6366f1', // indigo-500
];

const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatShortDateID(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const monthIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (monthIdx >= 0 && monthIdx < 12 && !Number.isNaN(day)) {
      return `${day} ${MONTHS_ID[monthIdx]}`;
    }
  }
  if (parts.length === 2) {
    const monthIdx = Number(parts[1]) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${MONTHS_ID[monthIdx]} ${parts[0].slice(2)}`;
    }
  }
  return isoDate.slice(5);
}

function formatFullDateID(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const monthIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (monthIdx >= 0 && monthIdx < 12 && !Number.isNaN(day)) {
      return `${day} ${MONTHS_ID[monthIdx]} ${parts[0]}`;
    }
  }
  return isoDate;
}

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 0) return 100_000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let nice: number;
  if (normalized <= 1.2) nice = 1.2;
  else if (normalized <= 1.5) nice = 1.5;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 2.5) nice = 2.5;
  else if (normalized <= 3) nice = 3;
  else if (normalized <= 4) nice = 4;
  else if (normalized <= 5) nice = 5;
  else if (normalized <= 6) nice = 6;
  else if (normalized <= 8) nice = 8;
  else nice = 10;
  return Math.ceil(nice * magnitude);
}

export function CategoryDonutChart({ items }: { items: CategoryBreakdownItem[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);

  const sorted = useMemo(
    () => [...items].filter((i) => i.total_amount > 0).sort((a, b) => b.total_amount - a.total_amount),
    [items],
  );

  const total = useMemo(() => sorted.reduce((acc, item) => acc + item.total_amount, 0), [sorted]);

  if (sorted.length === 0 || total <= 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
        <p className="text-sm font-medium text-[#5B736B]">Belum ada pengeluaran untuk ditampilkan.</p>
        <p className="mt-1 text-xs text-slate-400">Catat transaksi pertama agar porsi kategori terlihat di sini.</p>
      </div>
    );
  }

  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;
  const gapPx = sorted.length > 1 ? 2.5 : 0;

  let cumulativePercent = 0;
  const slices = sorted.map((item, idx) => {
    const fraction = item.total_amount / total;
    const rawDash = fraction * circumference;
    const dashLength = Math.max(1.5, rawDash - gapPx);
    const dashOffset = -cumulativePercent * circumference;
    cumulativePercent += fraction;
    return {
      ...item,
      color: PALETTE[idx % PALETTE.length],
      percent: Math.round(fraction * 100),
      exactPercent: fraction * 100,
      dashArray: `${dashLength} ${circumference - dashLength}`,
      dashOffset,
    };
  });

  const activeSlice = activeIndex !== null ? slices[activeIndex] ?? null : null;
  const visibleRows = showAll ? slices : slices.slice(0, 6);
  const hiddenCount = slices.length - visibleRows.length;

  return (
    <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      {/* Interactive Donut */}
      <div className="relative h-44 w-44 shrink-0">
        <svg
          viewBox="0 0 180 180"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label="Grafik pengeluaran per kategori"
        >
          <circle cx="90" cy="90" r={radius} fill="none" stroke="#ECF5F1" strokeWidth={strokeWidth} />
          {slices.map((s, idx) => {
            const isActive = activeIndex === idx;
            const isDimmed = activeIndex !== null && !isActive;
            return (
              <circle
                key={s.category_id ?? `${s.category_name}-${idx}`}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={s.color}
                strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={s.dashArray}
                strokeDashoffset={s.dashOffset}
                className="cursor-pointer transition-all duration-200"
                style={{ opacity: isDimmed ? 0.28 : 1 }}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
              />
            );
          })}
        </svg>

        {/* Dynamic Center Summary */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
          {activeSlice ? (
            <>
              <span className="max-w-full truncate text-[10px] font-semibold uppercase tracking-wide text-[#5B736B]">
                {activeSlice.category_name}
              </span>
              <span className="mt-0.5 text-sm font-extrabold text-[#132A23]">
                {formatCompactIDR(activeSlice.total_amount)}
              </span>
              <span
                className="mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                style={{ backgroundColor: activeSlice.color }}
              >
                {activeSlice.percent}% · {activeSlice.transaction_count}x
              </span>
            </>
          ) : (
            <>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5B736B]">
                Total Keluar
              </span>
              <span className="mt-0.5 text-sm font-extrabold text-[#132A23]">
                {formatCompactIDR(total)}
              </span>
              <span className="mt-0.5 text-[10px] font-medium text-slate-400">
                {slices.length} kategori
              </span>
            </>
          )}
        </div>
      </div>

      {/* Interactive Ranked Category Breakdown */}
      <div className="w-full min-w-0 flex-1 space-y-2">
        {visibleRows.map((s, idx) => {
          const isActive = activeIndex === idx;
          const isDimmed = activeIndex !== null && !isActive;
          return (
            <button
              key={s.category_id ?? `${s.category_name}-${idx}`}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
              className={`block w-full rounded-2xl px-3 py-2 text-left transition-all ${
                isActive
                  ? 'bg-[#F5FBF8] ring-1 ring-[#DCEBE4] shadow-2xs'
                  : 'hover:bg-slate-50/90'
              }`}
              style={{ opacity: isDimmed ? 0.55 : 1 }}
            >
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="truncate font-semibold text-[#132A23]">{s.category_name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    {s.transaction_count}x
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold text-[#132A23]">{formatIDR(s.total_amount)}</span>
                  <span
                    className="w-9 rounded-md py-0.5 text-center text-[11px] font-bold"
                    style={{
                      backgroundColor: `${s.color}18`,
                      color: s.color,
                    }}
                  >
                    {s.percent}%
                  </span>
                </div>
              </div>

              {/* Proportion bar */}
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(3, Math.min(100, s.exactPercent))}%`,
                    backgroundColor: s.color,
                  }}
                />
              </div>
            </button>
          );
        })}

        {slices.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="w-full rounded-xl py-1.5 text-center text-xs font-semibold text-emerald-700 transition hover:bg-[#E6F7EF]/60"
          >
            {showAll ? 'Tampilkan lebih ringkas' : `Lihat ${hiddenCount} kategori lainnya`}
          </button>
        )}

        <p className="pt-0.5 text-[11px] text-slate-400">
          Sentuh atau arahkan kursor ke kategori untuk menyorot porsinya.
        </p>
      </div>
    </div>
  );
}

interface TrendPoint {
  date: string;
  total_income: number;
  total_expenses: number;
  net_cash_flow: number;
}

type CashFlowFilter = 'all' | 'expense' | 'income';

export function CashFlowBarChart({ points }: { points: TrendPoint[] }) {
  const [filter, setFilter] = useState<CashFlowFilter>('all');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const visible = useMemo(() => points.slice(-14), [points]);

  const defaultSelected = useMemo(() => {
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      if (visible[i].total_expenses > 0 || visible[i].total_income > 0) {
        return visible[i].date;
      }
    }
    return visible[visible.length - 1]?.date ?? null;
  }, [visible]);

  if (visible.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
        <p className="text-sm font-medium text-[#5B736B]">Belum ada data tren pada rentang ini.</p>
        <p className="mt-1 text-xs text-slate-400">Grafik arus kas akan otomatis muncul setelah ada transaksi.</p>
      </div>
    );
  }

  const activeDate = selectedDate && visible.some((p) => p.date === selectedDate)
    ? selectedDate
    : defaultSelected;
  const activePoint = visible.find((p) => p.date === activeDate) ?? visible[visible.length - 1];

  const seriesValues = visible.flatMap((p) => {
    if (filter === 'expense') return [p.total_expenses];
    if (filter === 'income') return [p.total_income];
    return [p.total_income, p.total_expenses];
  });

  const rawMax = Math.max(0, ...seriesValues);
  const chartMax = computeNiceMax(rawMax);
  const midVal = Math.round(chartMax / 2);

  // Average & peak insights for the active filter
  const avgExpense = Math.round(
    visible.reduce((acc, p) => acc + p.total_expenses, 0) / visible.length,
  );
  const avgExpensePct = chartMax > 0 ? Math.min(100, Math.round((avgExpense / chartMax) * 100)) : 0;

  const peakPoint = visible.reduce((best, cur) => {
    const curVal = filter === 'income' ? cur.total_income : cur.total_expenses;
    const bestVal = filter === 'income' ? best.total_income : best.total_expenses;
    return curVal > bestVal ? cur : best;
  }, visible[0]);
  const peakVal = filter === 'income' ? peakPoint.total_income : peakPoint.total_expenses;

  return (
    <div className="mt-4 space-y-3.5">
      {/* Filter Pills + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-[#E6F7EF]/80 p-0.5 text-xs font-semibold">
          {(
            [
              { id: 'all', label: 'Masuk vs Keluar' },
              { id: 'expense', label: 'Pengeluaran' },
              { id: 'income', label: 'Pemasukan' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1 transition ${
                filter === tab.id
                  ? 'bg-white text-[#132A23] shadow-2xs'
                  : 'text-[#5B736B] hover:text-[#132A23]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          {filter !== 'expense' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Masuk
            </span>
          )}
          {filter !== 'income' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Keluar
            </span>
          )}
        </div>
      </div>

      {/* Interactive Selected-Day Detail Card (works on mobile tap & desktop hover) */}
      <div className="rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-xs font-bold text-[#132A23]">
            {formatFullDateID(activePoint.date)}
          </span>
          <span
            className={`text-xs font-bold ${
              activePoint.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            Selisih: {activePoint.net_cash_flow >= 0 ? '+' : ''}
            {formatIDR(activePoint.net_cash_flow)}
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-white/90 px-2.5 py-1.5 ring-1 ring-[#DCEBE4]/70">
            <span className="block text-[10px] font-medium text-slate-500">Pemasukan</span>
            <span className="font-bold text-emerald-700">{formatIDR(activePoint.total_income)}</span>
          </div>
          <div className="rounded-xl bg-white/90 px-2.5 py-1.5 ring-1 ring-[#DCEBE4]/70">
            <span className="block text-[10px] font-medium text-slate-500">Pengeluaran</span>
            <span className="font-bold text-rose-600">{formatIDR(activePoint.total_expenses)}</span>
          </div>
        </div>
      </div>

      {/* Chart Area with Y-Axis + Gridlines */}
      <div className="flex items-stretch gap-2">
        {/* Y-Axis Ticks */}
        <div className="flex h-44 w-14 shrink-0 flex-col justify-between pb-6 pt-1 text-right text-[10px] font-medium text-slate-400">
          <span>{formatCompactIDR(chartMax)}</span>
          <span>{formatCompactIDR(midVal)}</span>
          <span>Rp 0</span>
        </div>

        {/* Scrollable Bars Area */}
        <div className="relative min-w-0 flex-1 overflow-x-auto pb-1">
          <div className="relative min-w-[340px]">
            {/* Horizontal dashed gridlines */}
            <div className="pointer-events-none absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between">
              <div className="border-t border-dashed border-slate-200/90" />
              <div className="border-t border-dashed border-slate-200/90" />
              <div className="border-t border-slate-200" />
            </div>

            {/* Daily average reference line in Expense-only mode */}
            {filter === 'expense' && avgExpense > 0 && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-amber-500/80"
                style={{ bottom: `calc(1.5rem + ${(avgExpensePct / 100) * 9.25}rem)` }}
              >
                <span className="absolute -top-4 right-1 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200/80">
                  Rata-rata {formatCompactIDR(avgExpense)}
                </span>
              </div>
            )}

            {/* Bars */}
            <div className="relative z-10 flex h-44 items-end gap-1 pt-1">
              {visible.map((pt) => {
                const incH =
                  pt.total_income > 0
                    ? Math.max(5, Math.round((pt.total_income / chartMax) * 100))
                    : 0;
                const expH =
                  pt.total_expenses > 0
                    ? Math.max(5, Math.round((pt.total_expenses / chartMax) * 100))
                    : 0;
                const isSelected = pt.date === activePoint.date;

                return (
                  <button
                    key={pt.date}
                    type="button"
                    onMouseEnter={() => setSelectedDate(pt.date)}
                    onClick={() => setSelectedDate(pt.date)}
                    aria-label={`${formatFullDateID(pt.date)}: Masuk ${formatIDR(pt.total_income)}, Keluar ${formatIDR(pt.total_expenses)}`}
                    className={`group flex flex-1 flex-col items-center rounded-xl px-0.5 pt-1 transition ${
                      isSelected ? 'bg-[#E6F7EF]/70 ring-1 ring-emerald-500/20' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex h-[148px] w-full items-end justify-center gap-1 pb-0.5">
                      {filter !== 'expense' && (
                        <div
                          className={`rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 transition-all duration-300 ${
                            filter === 'all' ? 'w-2.5 sm:w-3' : 'w-4 sm:w-5'
                          } ${isSelected ? 'opacity-100 shadow-xs' : 'opacity-80 group-hover:opacity-100'}`}
                          style={{ height: `${incH}%` }}
                        />
                      )}
                      {filter !== 'income' && (
                        <div
                          className={`rounded-t-md bg-gradient-to-t from-rose-600 to-rose-400 transition-all duration-300 ${
                            filter === 'all' ? 'w-2.5 sm:w-3' : 'w-4 sm:w-5'
                          } ${isSelected ? 'opacity-100 shadow-xs' : 'opacity-80 group-hover:opacity-100'}`}
                          style={{ height: `${expH}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`mt-1 whitespace-nowrap text-[10px] ${
                        isSelected ? 'font-bold text-[#132A23]' : 'font-medium text-slate-500'
                      }`}
                    >
                      {formatShortDateID(pt.date)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Insight Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        <span>
          Rata-rata keluar/hari:{' '}
          <strong className="font-semibold text-[#132A23]">{formatIDR(avgExpense)}</strong>
        </span>
        {peakVal > 0 && (
          <span>
            {filter === 'income' ? 'Pemasukan tertinggi' : 'Pengeluaran tertinggi'}:{' '}
            <strong className="font-semibold text-[#132A23]">
              {formatShortDateID(peakPoint.date)} ({formatCompactIDR(peakVal)})
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}
