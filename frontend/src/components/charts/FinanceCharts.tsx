import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '@/app/providers/ThemeContext';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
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

export function CategoryDonutChart({ items }: { items: CategoryBreakdownItem[] }) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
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
        <p className="text-sm font-medium text-[#5B736B]">{t('charts.noExpenseData')}</p>
        <p className="mt-1 text-xs text-slate-400">{t('charts.noExpenseHint')}</p>
      </div>
    );
  }

  const slices = sorted.map((item, idx) => {
    const fraction = item.total_amount / total;
    return {
      ...item,
      color: PALETTE[idx % PALETTE.length],
      percent: Math.round(fraction * 100),
      exactPercent: fraction * 100,
    };
  });

  const activeSlice = activeIndex !== null ? slices[activeIndex] ?? null : null;
  const visibleRows = showAll ? slices : slices.slice(0, 6);
  const hiddenCount = slices.length - visibleRows.length;

  return (
    <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      {/* Interactive Recharts Donut */}
      <div className="relative h-48 w-48 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="total_amount"
              nameKey="category_name"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={82}
              paddingAngle={slices.length > 1 ? 3 : 0}
              cornerRadius={6}
              stroke="none"
              isAnimationActive
              animationDuration={700}
              animationEasing="ease-out"
              onMouseEnter={(_, idx) => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onClick={(_, idx) => setActiveIndex((prev) => (prev === idx ? null : idx))}
            >
              {slices.map((s, idx) => {
                const isDimmed = activeIndex !== null && activeIndex !== idx;
                return (
                  <Cell
                    key={s.category_id ?? `${s.category_name}-${idx}`}
                    fill={s.color}
                    fillOpacity={isDimmed ? 0.28 : 1}
                    className="cursor-pointer transition-opacity duration-200 outline-none"
                  />
                );
              })}
            </Pie>
            <Tooltip
              formatter={(value) => formatIDR(Number(value ?? 0))}
              contentStyle={{
                borderRadius: '14px',
                border: isDark ? '1px solid #1F352E' : '1px solid #DCEBE4',
                backgroundColor: isDark ? '#12201C' : '#FFFFFF',
                color: isDark ? '#EBF5F0' : '#132A23',
                boxShadow: '0 8px 24px rgba(19, 42, 35, 0.14)',
                fontSize: '12px',
              }}
              itemStyle={{ color: isDark ? '#EBF5F0' : '#132A23' }}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Dynamic Center Summary */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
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
                {t('charts.totalOut')}
              </span>
              <span className="mt-0.5 text-sm font-extrabold text-[#132A23]">
                {formatCompactIDR(total)}
              </span>
              <span className="mt-0.5 text-[10px] font-medium text-slate-400">
                {t('charts.categoriesCount', { count: slices.length })}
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
                  <span className="font-bold text-[#132A23]">
                    <AnimatedIDR value={s.total_amount} />
                  </span>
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

              {/* Animated Motion Proportion Bar */}
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  className="h-full rounded-full"
                  style={{ backgroundColor: s.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(3, Math.min(100, s.exactPercent))}%` }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1], delay: idx * 0.04 }}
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
            {showAll ? t('charts.showLess') : t('charts.showMore', { count: hiddenCount })}
          </button>
        )}

        <p className="pt-0.5 text-[11px] text-slate-400">
          {t('charts.hoverHint')}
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

interface CustomTooltipPayload {
  payload?: TrendPoint & { shortDate: string };
}

function CashFlowTooltip({ active, payload }: { active?: boolean; payload?: CustomTooltipPayload[] }) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-2xl border border-[#DCEBE4] bg-white/95 p-3 text-xs shadow-lg shadow-emerald-950/10 backdrop-blur">
      <p className="font-bold text-[#132A23]">{formatFullDateID(pt.date)}</p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#5B736B]">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> {t('charts.inLabel')}
          </span>
          <span className="font-bold text-emerald-700">{formatIDR(pt.total_income)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#5B736B]">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> {t('charts.outLabel')}
          </span>
          <span className="font-bold text-rose-600">{formatIDR(pt.total_expenses)}</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1">
          <span className="text-[#5B736B]">{t('charts.netLabel')}</span>
          <span className={`font-extrabold ${pt.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
            {pt.net_cash_flow >= 0 ? '+' : ''}
            {formatIDR(pt.net_cash_flow)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CashFlowBarChart({ points }: { points: TrendPoint[] }) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const [filter, setFilter] = useState<CashFlowFilter>('all');

  const chartData = useMemo(
    () =>
      points.slice(-14).map((pt) => ({
        ...pt,
        shortDate: formatShortDateID(pt.date),
      })),
    [points],
  );

  if (chartData.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
        <p className="text-sm font-medium text-[#5B736B]">{t('charts.noTrendData')}</p>
        <p className="mt-1 text-xs text-slate-400">{t('charts.noTrendHint')}</p>
      </div>
    );
  }

  const avgExpense = Math.round(
    chartData.reduce((acc, p) => acc + p.total_expenses, 0) / chartData.length,
  );

  const peakPoint = chartData.reduce((best, cur) => {
    const curVal = filter === 'income' ? cur.total_income : cur.total_expenses;
    const bestVal = filter === 'income' ? best.total_income : best.total_expenses;
    return curVal > bestVal ? cur : best;
  }, chartData[0]);
  const peakVal = filter === 'income' ? peakPoint.total_income : peakPoint.total_expenses;

  return (
    <div className="mt-4 space-y-4">
      {/* Animated Filter Pills + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-[#E6F7EF]/80 p-0.5 text-xs font-semibold">
          {(
            [
              { id: 'all', label: t('charts.filterAll') },
              { id: 'expense', label: t('charts.filterExpense') },
              { id: 'income', label: t('charts.filterIncome') },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative rounded-lg px-3 py-1.5 transition-colors ${
                  active ? 'text-[#132A23]' : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="cashflow-filter-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          {filter !== 'expense' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> {t('common.income')}
            </span>
          )}
          {filter !== 'income' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> {t('common.expense')}
            </span>
          )}
        </div>
      </div>

      {/* Recharts BarChart */}
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 2 }} barGap={4}>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={isDark ? '#1F352E' : '#E2EFE9'}
            />
            <XAxis
              dataKey="shortDate"
              tick={{ fontSize: 11, fill: isDark ? '#8AA89E' : '#5B736B' }}
              axisLine={{ stroke: isDark ? '#1F352E' : '#DCEBE4' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => formatCompactIDR(Number(v ?? 0))}
              tick={{ fontSize: 10, fill: isDark ? '#8AA89E' : '#64748B' }}
              axisLine={false}
              tickLine={false}
              width={58}
            />
            <Tooltip
              content={<CashFlowTooltip />}
              cursor={{ fill: isDark ? '#10B981' : '#E6F7EF', fillOpacity: isDark ? 0.14 : 0.45 }}
            />
            {filter === 'expense' && avgExpense > 0 && (
              <ReferenceLine
                y={avgExpense}
                stroke="#f59e0b"
                strokeDasharray="4 4"
                label={{
                  value: t('charts.avgLabel', { amount: formatCompactIDR(avgExpense) }),
                  position: 'insideTopRight',
                  fill: '#b45309',
                  fontSize: 10,
                  fontWeight: 700,
                }}
              />
            )}
            {filter !== 'expense' && (
              <Bar
                dataKey="total_income"
                name={t('common.income')}
                fill="#10b981"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
                isAnimationActive
                animationDuration={650}
              />
            )}
            {filter !== 'income' && (
              <Bar
                dataKey="total_expenses"
                name={t('common.expense')}
                fill="#f43f5e"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
                isAnimationActive
                animationDuration={650}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Quick Insight Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCEBE4]/60 pt-3 text-xs text-[#5B736B]">
        <span>
          {t('charts.avgDailyOut')}{' '}
          <strong className="font-bold text-[#132A23]">
            <AnimatedIDR value={avgExpense} />
          </strong>
        </span>
        {peakVal > 0 && (
          <span>
            {filter === 'income' ? t('charts.highestIncome') : t('charts.highestExpense')}{' '}
            <strong className="font-bold text-[#132A23]">
              {formatShortDateID(peakPoint.date)} ({formatCompactIDR(peakVal)})
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}
