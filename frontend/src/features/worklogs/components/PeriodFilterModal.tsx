import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  buildCalendarCells,
  DAYS_EN,
  DAYS_ID,
  formatDateLocale,
  formatYearMonthLabel,
  getMonthDateBounds,
  MONTHS_EN,
  MONTHS_ID,
  shiftYearMonth,
} from '../utils';

interface PeriodFilterModalProps {
  open: boolean;
  isEn: boolean;
  todayISO: string;
  currentMonth: string;
  selectedMonth: string;
  customRange: { start: string; end: string } | null;
  onClose: () => void;
  onApplyMonth: (ym: string) => void;
  onApplyCustomRange: (start: string, end: string) => void;
}

export function PeriodFilterModal({
  open,
  isEn,
  todayISO,
  currentMonth,
  selectedMonth,
  customRange,
  onClose,
  onApplyMonth,
  onApplyCustomRange,
}: PeriodFilterModalProps) {
  const { t } = useTranslation();
  const formatDateID = (iso: string) => formatDateLocale(iso, isEn);

  const [filterTab, setFilterTab] = useState<'month' | 'custom'>('month');
  const [draftYear, setDraftYear] = useState(() => Number(currentMonth.slice(0, 4)));
  const [draftMonth, setDraftMonth] = useState(currentMonth);
  const [draftStart, setDraftStart] = useState(() => getMonthDateBounds(currentMonth).start);
  const [draftEnd, setDraftEnd] = useState(() => getMonthDateBounds(currentMonth).end);
  const [calendarMonth, setCalendarMonth] = useState(currentMonth);
  const [pickingBound, setPickingBound] = useState<'start' | 'end'>('start');
  const [filterError, setFilterError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFilterError(null);
    setPickingBound('start');
    if (customRange) {
      setFilterTab('custom');
      const ym = customRange.start.slice(0, 7);
      setDraftYear(Number(ym.slice(0, 4)));
      setDraftMonth(ym);
      setDraftStart(customRange.start);
      setDraftEnd(customRange.end);
      setCalendarMonth(ym);
    } else {
      setFilterTab('month');
      setDraftYear(Number(selectedMonth.slice(0, 4)));
      setDraftMonth(selectedMonth);
      const bounds = getMonthDateBounds(selectedMonth);
      setDraftStart(bounds.start);
      setDraftEnd(bounds.end);
      setCalendarMonth(selectedMonth);
    }
  }, [open, customRange, selectedMonth]);

  if (!open) return null;

  const selectDraftMonth = (ym: string) => {
    setDraftMonth(ym);
    setDraftYear(Number(ym.slice(0, 4)));
    const bounds = getMonthDateBounds(ym);
    setDraftStart(bounds.start);
    setDraftEnd(bounds.end);
    setCalendarMonth(ym);
    setFilterError(null);
  };

  const handleCalendarDayClick = (iso: string) => {
    setFilterError(null);
    if (pickingBound === 'start') {
      setDraftStart(iso);
      if (draftEnd && iso > draftEnd) {
        setDraftEnd(iso);
      }
      setPickingBound('end');
    } else {
      if (draftStart && iso < draftStart) {
        setDraftEnd(draftStart);
        setDraftStart(iso);
      } else {
        setDraftEnd(iso);
      }
      setPickingBound('start');
    }
  };

  const applyFilterModal = () => {
    if (filterTab === 'month') {
      onApplyMonth(draftMonth);
      onClose();
      return;
    }
    if (!draftStart || !draftEnd || draftEnd < draftStart) {
      setFilterError(t('worklogs.filterDateOrderErr'));
      return;
    }
    const bounds = getMonthDateBounds(draftStart.slice(0, 7));
    if (draftStart === bounds.start && draftEnd === bounds.end) {
      onApplyMonth(draftStart.slice(0, 7));
    } else {
      onApplyCustomRange(draftStart, draftEnd);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A23]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.filterModalTitle')}</h2>
              <p className="mt-0.5 text-xs text-[#5B736B]">{t('worklogs.filterModalDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-[#F5FBF8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-2xl bg-[#F5FBF8] p-1 ring-1 ring-[#DCEBE4]/80">
          <button
            type="button"
            onClick={() => {
              setFilterTab('month');
              setFilterError(null);
            }}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              filterTab === 'month'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#5B736B] hover:text-[#132A23]'
            }`}
          >
            {t('worklogs.filterTabMonth')}
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterTab('custom');
              setFilterError(null);
            }}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              filterTab === 'custom'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#5B736B] hover:text-[#132A23]'
            }`}
          >
            {t('worklogs.filterTabCustom')}
          </button>
        </div>

        {filterTab === 'month' ? (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/70 px-3 py-2">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => setDraftYear((y) => y - 1)}
                className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-extrabold tracking-wide text-[#132A23]">{draftYear}</span>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => setDraftYear((y) => y + 1)}
                className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {(isEn ? MONTHS_EN : MONTHS_ID).map((label, idx) => {
                const ym = `${draftYear}-${String(idx + 1).padStart(2, '0')}`;
                const isSelected = draftMonth === ym;
                const isCurrent = currentMonth === ym;
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => selectDraftMonth(ym)}
                    className={`relative rounded-xl border py-2.5 text-xs font-semibold transition ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs shadow-emerald-600/25'
                        : isCurrent
                          ? 'border-emerald-300 bg-[#E6F7EF]/60 text-emerald-800 hover:bg-[#E6F7EF]'
                          : 'border-[#DCEBE4]/80 bg-white text-[#132A23] hover:border-emerald-300 hover:bg-[#F5FBF8]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8] px-3.5 py-2.5 text-xs">
              <span className="font-medium text-[#5B736B]">
                {formatDateID(draftStart)} – {formatDateID(draftEnd)}
              </span>
              <button
                type="button"
                onClick={() => selectDraftMonth(currentMonth)}
                className="font-semibold text-emerald-700 hover:underline"
              >
                {t('worklogs.filterThisMonth')}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickingBound('start');
                  if (draftStart) setCalendarMonth(draftStart.slice(0, 7));
                }}
                className={`rounded-2xl border px-3 py-2 text-left transition ${
                  pickingBound === 'start'
                    ? 'border-emerald-500 bg-[#E6F7EF]/70 ring-2 ring-emerald-500/20'
                    : 'border-[#DCEBE4] bg-[#F5FBF8]/60 hover:border-emerald-300'
                }`}
              >
                <p className="text-[10px] font-semibold text-[#5B736B]">{t('worklogs.filterStartDate')}</p>
                <p className="mt-0.5 text-xs font-bold text-[#132A23]">{formatDateID(draftStart)}</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickingBound('end');
                  if (draftEnd) setCalendarMonth(draftEnd.slice(0, 7));
                }}
                className={`rounded-2xl border px-3 py-2 text-left transition ${
                  pickingBound === 'end'
                    ? 'border-emerald-500 bg-[#E6F7EF]/70 ring-2 ring-emerald-500/20'
                    : 'border-[#DCEBE4] bg-[#F5FBF8]/60 hover:border-emerald-300'
                }`}
              >
                <p className="text-[10px] font-semibold text-[#5B736B]">{t('worklogs.filterEndDate')}</p>
                <p className="mt-0.5 text-xs font-bold text-[#132A23]">{formatDateID(draftEnd)}</p>
              </button>
            </div>

            <div className="rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/60 p-3">
              <div className="mb-2.5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous calendar month"
                  onClick={() => setCalendarMonth((m) => shiftYearMonth(m, -1))}
                  className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-extrabold tracking-wide text-[#132A23]">
                  {formatYearMonthLabel(calendarMonth, isEn)}
                </span>
                <button
                  type="button"
                  aria-label="Next calendar month"
                  onClick={() => setCalendarMonth((m) => shiftYearMonth(m, 1))}
                  className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center">
                {(isEn ? DAYS_EN : DAYS_ID).map((dayLabel) => (
                  <span key={dayLabel} className="py-1 text-[10px] font-semibold text-[#5B736B]">
                    {dayLabel}
                  </span>
                ))}

                {buildCalendarCells(calendarMonth).map((cell) => {
                  const isStart = cell.iso === draftStart;
                  const isEnd = cell.iso === draftEnd;
                  const isInRange =
                    Boolean(draftStart && draftEnd) && cell.iso > draftStart && cell.iso < draftEnd;
                  const isToday = cell.iso === todayISO;
                  const isSingleDay = isStart && isEnd;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleCalendarDayClick(cell.iso)}
                      className={`relative mx-auto flex h-8 w-full items-center justify-center text-xs font-semibold transition ${
                        isStart || isEnd
                          ? `bg-emerald-600 text-white shadow-xs ${
                              isSingleDay ? 'rounded-xl' : isStart ? 'rounded-l-xl' : 'rounded-r-xl'
                            }`
                          : isInRange
                            ? 'bg-[#E6F7EF] text-emerald-800 hover:bg-emerald-100'
                            : cell.inMonth
                              ? 'rounded-xl text-[#132A23] hover:bg-white'
                              : 'rounded-xl text-[#5B736B]/40 hover:bg-white/60'
                      }`}
                    >
                      <span>{cell.day}</span>
                      {isToday && !isStart && !isEnd && (
                        <span className="absolute bottom-1 h-1 w-1 rounded-full bg-emerald-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8] px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectDraftMonth(currentMonth)}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  {t('worklogs.filterThisMonth')}
                </button>
                <span className="text-[#5B736B]/50">·</span>
                <button
                  type="button"
                  onClick={() => selectDraftMonth(shiftYearMonth(currentMonth, -1))}
                  className="font-semibold text-[#5B736B] hover:text-[#132A23] hover:underline"
                >
                  {t('worklogs.filterPrevMonth')}
                </button>
              </div>
              {draftStart && draftEnd && draftEnd >= draftStart && (
                <span className="font-bold text-emerald-700">
                  {t('worklogs.filterDaysSelected', {
                    count:
                      Math.round(
                        (new Date(`${draftEnd}T00:00:00Z`).getTime() -
                          new Date(`${draftStart}T00:00:00Z`).getTime()) /
                          86_400_000,
                      ) + 1,
                  })}
                </span>
              )}
            </div>
          </div>
        )}

        {filterError && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {filterError}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2 border-t border-[#DCEBE4]/80 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DCEBE4] bg-white px-4 py-2 text-xs font-semibold text-[#5B736B] transition hover:bg-[#F5FBF8]"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={applyFilterModal}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            {t('worklogs.filterApply')}
          </button>
        </div>
      </div>
    </div>
  );
}
