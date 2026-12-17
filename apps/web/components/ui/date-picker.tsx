'use client';

import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(value: string): string {
  const parsed = parseIsoDate(value);
  if (!parsed) {
    return '';
  }
  const day = String(parsed.day).padStart(2, '0');
  const monthShort = MONTHS[parsed.month]!.slice(0, 3);
  return `${day} ${monthShort} ${parsed.year}`;
}

function localTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  id,
  placeholder = 'Select date',
  allowClear = false,
  disabled = false,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  min?: string;
  max?: string;
  id?: string;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const todayIso = useMemo(() => localTodayIso(), []);
  const parsedValue = useMemo(() => parseIsoDate(value), [value]);

  const [viewYear, setViewYear] = useState<number>(() => {
    const initial = parseIsoDate(value) ?? parseIsoDate(todayIso)!;
    return initial.year;
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const initial = parseIsoDate(value) ?? parseIsoDate(todayIso)!;
    return initial.month;
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    const target = parseIsoDate(value) ?? parseIsoDate(todayIso)!;
    setViewYear(target.year);
    setViewMonth(target.month);
  }, [open, value, todayIso]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handlePointerDown(event: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function stepMonth(delta: number): void {
    const nextDate = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(nextDate.getFullYear());
    setViewMonth(nextDate.getMonth());
  }

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const grid: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const prev = new Date(viewYear, viewMonth - 1, d);
      grid.push({
        iso: toIsoDate(prev.getFullYear(), prev.getMonth(), prev.getDate()),
        day: d,
        inMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      grid.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        day: d,
        inMonth: true,
      });
    }

    const trailing = (7 - (grid.length % 7)) % 7;
    for (let d = 1; d <= trailing; d++) {
      const next = new Date(viewYear, viewMonth + 1, d);
      grid.push({
        iso: toIsoDate(next.getFullYear(), next.getMonth(), next.getDate()),
        day: d,
        inMonth: false,
      });
    }

    return grid;
  }, [viewYear, viewMonth]);

  function isDisabledDate(iso: string): boolean {
    if (min && iso < min) {
      return true;
    }
    if (max && iso > max) {
      return true;
    }
    return false;
  }

  function selectDate(iso: string): void {
    if (isDisabledDate(iso)) {
      return;
    }
    onChange(iso);
    setOpen(false);
  }

  const displayLabel = formatDisplayDate(value);
  const yearOptions = useMemo(() => {
    const base = viewYear;
    const list: number[] = [];
    for (let y = base - 5; y <= base + 5; y++) {
      list.push(y);
    }
    return list;
  }, [viewYear]);

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <button
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((curr) => !curr)}
        className={cn(
          'flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-control border bg-surface px-3.5 text-left text-sm transition-all duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50',
          open
            ? 'border-accent ring-3 ring-accent/15'
            : 'border-control hover:border-text/40',
        )}
      >
        <span className={cn('pos-tabular truncate', displayLabel ? 'font-medium text-text' : 'text-muted')}>
          {displayLabel || placeholder}
        </span>
        <Calendar
          aria-hidden="true"
          className={cn('size-4 shrink-0 transition-colors', open ? 'text-accent' : 'text-muted')}
          strokeWidth={1.8}
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose date"
          className="pos-animate-enter absolute left-0 top-[calc(100%+6px)] z-40 w-[18.5rem] rounded-panel border border-border bg-surface p-3.5 shadow-[var(--pos-shadow-lg)]"
        >
          {/* Header: Prev / Month + Year / Next */}
          <div className="mb-3 flex items-center justify-between gap-1.5">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => stepMonth(-1)}
              className="flex size-8 cursor-pointer items-center justify-center rounded-control text-muted transition-colors hover:bg-surface-muted hover:text-text"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>

            <div className="flex items-center gap-1">
              <select
                aria-label="Month"
                value={viewMonth}
                onChange={(event) => setViewMonth(Number(event.target.value))}
                className="h-8 cursor-pointer rounded-control border border-transparent bg-transparent px-1.5 text-sm font-semibold text-text hover:bg-surface-muted focus-visible:border-accent focus-visible:outline-none"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={viewYear}
                onChange={(event) => setViewYear(Number(event.target.value))}
                className="pos-tabular h-8 cursor-pointer rounded-control border border-transparent bg-transparent px-1.5 text-sm font-semibold text-text hover:bg-surface-muted focus-visible:border-accent focus-visible:outline-none"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              aria-label="Next month"
              onClick={() => stepMonth(1)}
              className="flex size-8 cursor-pointer items-center justify-center rounded-control text-muted transition-colors hover:bg-surface-muted hover:text-text"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>

          {/* Weekday headers */}
          <div className="mb-1 grid grid-cols-7 text-center">
            {WEEKDAYS.map((day) => (
              <span
                key={day}
                className="py-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-muted"
              >
                {day}
              </span>
            ))}
          </div>

          {/* Day grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell) => {
              const disabledDay = isDisabledDate(cell.iso);
              const isSelected = parsedValue !== null && cell.iso === value;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabledDay}
                  aria-pressed={isSelected}
                  onClick={() => selectDate(cell.iso)}
                  className={cn(
                    'pos-tabular flex size-9 items-center justify-center rounded-control text-xs font-medium transition-colors duration-100',
                    disabledDay
                      ? 'cursor-not-allowed text-muted/35'
                      : isSelected
                        ? 'cursor-pointer bg-accent font-semibold text-on-accent shadow-[var(--pos-shadow-xs)]'
                        : cell.inMonth
                          ? 'cursor-pointer text-text hover:bg-surface-muted'
                          : 'cursor-pointer text-muted/60 hover:bg-surface-muted hover:text-text',
                    isToday && !isSelected && !disabledDay
                      ? 'ring-1 ring-inset ring-accent/60 font-semibold text-accent'
                      : null,
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer actions */}
          <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
            <button
              type="button"
              disabled={isDisabledDate(todayIso)}
              onClick={() => selectDate(todayIso)}
              className="cursor-pointer rounded-control px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              Today
            </button>
            {allowClear && value ? (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="cursor-pointer rounded-control px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-text"
              >
                Clear
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-control px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-text"
              >
                Done
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
