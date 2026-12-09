import React, { useMemo, useState } from 'react';
import { useLocale, useTranslator } from '@zavorth/ui';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconPlayerPlay,
  IconPlus,
} from '@tabler/icons-react';
import type { CronJob } from '../../../../electron/bridge/IpcContracts';

export type CalendarScale = 'month' | 'week' | 'day';

export interface ScheduledOccurrence {
  readonly job: CronJob;
  readonly hour: number;
  readonly minute: number;
  readonly timeLabel: string;
}

export interface ScheduleCalendarViewProps {
  readonly jobs: readonly CronJob[];
  readonly onCreateAtSlot: (timeValue: string, dayOfWeek?: number) => void;
  readonly onTriggerJob: (job: CronJob) => void;
}

function matchesCronField(field: string, value: number, isDow = false): boolean {
  const clean = field.trim();
  if (clean === '*') return true;

  for (const part of clean.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token.startsWith('*/')) {
      const step = Number(token.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
      continue;
    }
    if (token.includes('-')) {
      const [rawStart, rawEnd] = token.split('-');
      const start = Number(rawStart);
      const end = Number(rawEnd);
      if (Number.isInteger(start) && Number.isInteger(end)) {
        const normalized = isDow && value === 0 && end === 7 ? 7 : value;
        if (normalized >= start && normalized <= end) return true;
      }
      continue;
    }
    const single = Number(token);
    if (Number.isInteger(single)) {
      if (single === value || (isDow && single === 7 && value === 0)) return true;
    }
  }
  return false;
}

/** Projects real CronJob schedules onto a specific local calendar date. */
export function projectJobsForDate(
  jobs: readonly CronJob[],
  date: Date,
): readonly ScheduledOccurrence[] {
  const dom = date.getDate();
  const month = date.getMonth() + 1;
  const dow = date.getDay();
  const results: ScheduledOccurrence[] = [];

  for (const job of jobs) {
    const raw = (job.schedule || '').trim();
    const parts = raw.split(/\s+/);
    if (parts.length !== 5) continue;
    const [minPart, hourPart, domPart, monPart, dowPart] = parts;
    if (!matchesCronField(monPart, month)) continue;
    if (!matchesCronField(domPart, dom)) continue;
    if (!matchesCronField(dowPart, dow, true)) continue;

    const minute = Number.isInteger(Number(minPart)) ? Number(minPart) : 0;
    if (hourPart === '*') {
      results.push({
        job,
        hour: 9,
        minute,
        timeLabel: `*/h:${String(minute).padStart(2, '0')}`,
      });
    } else {
      const hours = hourPart
        .split(',')
        .map((h) => Number(h.trim()))
        .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23);
      for (const hour of hours.length > 0 ? hours : [9]) {
        results.push({
          job,
          hour,
          minute,
          timeLabel: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        });
      }
    }
  }

  return results.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const ScheduleCalendarView: React.FC<ScheduleCalendarViewProps> = ({
  jobs,
  onCreateAtSlot,
  onTriggerJob,
}) => {
  const t = useTranslator();
  const locale = useLocale();

  const [scale, setScale] = useState<CalendarScale>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const today = useMemo(() => new Date(), []);

  const dayNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    // Jan 4, 2026 is a Sunday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 0, 4 + i)));
  }, [locale]);

  const monthTitle = useMemo(() => {
    return anchorDate.toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
    });
  }, [anchorDate, locale]);

  const navigate = (delta: number) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (scale === 'month') next.setMonth(next.getMonth() + delta);
      else if (scale === 'week') next.setDate(next.getDate() + delta * 7);
      else next.setDate(next.getDate() + delta);
      return next;
    });
  };

  const monthCells = useMemo(() => {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;
    const cells: Date[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(year, month, 1 - startOffset + i);
      cells.push(d);
    }
    return cells;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(anchorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [anchorDate]);

  const dayOccurrences = useMemo(
    () => projectJobsForDate(jobs, anchorDate),
    [jobs, anchorDate],
  );

  const dayHours = useMemo(() => Array.from({ length: 18 }, (_, i) => i + 6), []);

  return (
    <div data-testid="schedule-calendar-view" className="flex flex-col gap-4 zv-animate-fade">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-zv-line/70 bg-zv-surface/70 p-0.5">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="px-2.5 py-1 rounded-md text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {t('schedule.calendar.today')}
            </button>
            <button
              type="button"
              onClick={() => navigate(1)}
              className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              aria-label={t('action.forward')}
            >
              <IconChevronRight size={14} />
            </button>
          </div>

          <h2 className="m-0 text-sm font-semibold capitalize text-zv-primary">
            {scale === 'day'
              ? anchorDate.toLocaleDateString(locale, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })
              : monthTitle}
          </h2>
        </div>

        <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11.5px]">
          {(
            [
              { id: 'month', labelKey: 'schedule.calendar.month' },
              { id: 'week', labelKey: 'schedule.calendar.week' },
              { id: 'day', labelKey: 'schedule.calendar.day' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`calendar-scale-${item.id}`}
              onClick={() => setScale(item.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition-all duration-150 cursor-pointer ${
                scale === item.id
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Month Grid */}
      {scale === 'month' && (
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/40 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-zv-line/60 bg-zv-surface/70">
            {dayNames.map((name) => (
              <div
                key={name}
                className="px-2.5 py-2 text-[11px] font-medium text-zv-muted text-center"
              >
                {name}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((cellDate, idx) => {
              const isCurrentMonth = cellDate.getMonth() === anchorDate.getMonth();
              const isToday = isSameDay(cellDate, today);
              const occurrences = projectJobsForDate(jobs, cellDate);
              return (
                <div
                  key={`${cellDate.toISOString()}-${idx}`}
                  onClick={() => onCreateAtSlot('09:00', cellDate.getDay())}
                  className={`group min-h-[86px] border-b border-r border-zv-line/40 p-2 flex flex-col gap-1 transition-colors cursor-pointer hover:bg-zv-hover/60 ${
                    !isCurrentMonth ? 'opacity-45 bg-zv-sunken/20' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium ${
                        isToday
                          ? 'bg-zv-primary text-zv-canvas font-semibold'
                          : 'text-zv-secondary'
                      }`}
                    >
                      {cellDate.getDate()}
                    </span>
                    <IconPlus
                      size={11}
                      className="text-zv-muted opacity-0 group-hover:opacity-100 transition-opacity"
                    />
                  </div>
                  <div className="flex flex-col gap-1 overflow-hidden">
                    {occurrences.slice(0, 2).map((occ) => (
                      <button
                        key={`${occ.job.id}-${occ.timeLabel}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTriggerJob(occ.job);
                        }}
                        title={`${occ.timeLabel} · ${occ.job.name || occ.job.prompt || ''}`}
                        className="flex items-center gap-1 rounded-md bg-zv-canvas/90 border border-zv-line/60 px-1.5 py-0.5 text-left text-[10.5px] text-zv-primary hover:border-zv-line-strong transition-colors truncate cursor-pointer"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                            occ.job.enabled ? 'bg-zv-success-solid' : 'bg-zv-muted'
                          }`}
                        />
                        <span className="font-mono text-[9.5px] text-zv-muted shrink-0">
                          {occ.timeLabel}
                        </span>
                        <span className="truncate">{occ.job.name || occ.job.prompt}</span>
                      </button>
                    ))}
                    {occurrences.length > 2 && (
                      <span className="text-[10px] text-zv-muted px-1">
                        +{occurrences.length - 2}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Week View */}
      {scale === 'week' && (
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
          {weekDays.map((dayDate) => {
            const isToday = isSameDay(dayDate, today);
            const occurrences = projectJobsForDate(jobs, dayDate);
            return (
              <div
                key={dayDate.toISOString()}
                className={`rounded-2xl border p-2.5 flex flex-col gap-2 min-h-[220px] ${
                  isToday
                    ? 'border-zv-primary/40 bg-zv-surface/80'
                    : 'border-zv-line/65 bg-zv-surface/40'
                }`}
              >
                <div className="flex items-center justify-between border-b border-zv-line/40 pb-1.5">
                  <div className="flex flex-col">
                    <span className="text-[10.5px] uppercase tracking-wide text-zv-muted">
                      {dayNames[dayDate.getDay()]}
                    </span>
                    <span
                      className={`text-sm font-semibold ${
                        isToday ? 'text-zv-primary' : 'text-zv-secondary'
                      }`}
                    >
                      {dayDate.getDate()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateAtSlot('09:00', dayDate.getDay())}
                    className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    title={t('schedule.calendar.scheduleHere')}
                  >
                    <IconPlus size={12} />
                  </button>
                </div>

                {occurrences.length === 0 ? (
                  <span className="text-[11px] text-zv-muted/70 mt-4 text-center">
                    {t('schedule.calendar.noRoutines')}
                  </span>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {occurrences.map((occ) => (
                      <button
                        key={`${occ.job.id}-${occ.timeLabel}`}
                        type="button"
                        onClick={() => onTriggerJob(occ.job)}
                        className="flex flex-col gap-0.5 rounded-xl border border-zv-line/60 bg-zv-canvas/90 p-2 text-left hover:border-zv-line-strong transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[10px] text-zv-muted">
                            {occ.timeLabel}
                          </span>
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              occ.job.enabled ? 'bg-zv-success-solid' : 'bg-zv-muted'
                            }`}
                          />
                        </div>
                        <span className="text-[11.5px] font-medium text-zv-primary line-clamp-2">
                          {occ.job.name || occ.job.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Day Timeline */}
      {scale === 'day' && (
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/40 divide-y divide-zv-line/40 overflow-hidden">
          {dayHours.map((hour) => {
            const slotLabel = `${String(hour).padStart(2, '0')}:00`;
            const slotJobs = dayOccurrences.filter((occ) => occ.hour === hour);
            return (
              <div
                key={hour}
                className="group flex items-center gap-3 px-4 py-2.5 hover:bg-zv-hover/40 transition-colors"
              >
                <span className="w-12 font-mono text-[11px] text-zv-muted shrink-0">
                  {slotLabel}
                </span>
                <div className="flex-1 flex flex-wrap items-center gap-2 min-h-[24px]">
                  {slotJobs.map((occ) => (
                    <div
                      key={`${occ.job.id}-${occ.timeLabel}`}
                      className="inline-flex items-center gap-2 rounded-full border border-zv-line/70 bg-zv-canvas px-3 py-1 text-[11.5px] text-zv-primary"
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          occ.job.enabled ? 'bg-zv-success-solid' : 'bg-zv-muted'
                        }`}
                      />
                      <IconClock size={11} className="text-zv-muted" />
                      <span className="font-mono text-[10.5px] text-zv-muted">
                        {occ.timeLabel}
                      </span>
                      <span className="font-medium">{occ.job.name || occ.job.prompt}</span>
                      <button
                        type="button"
                        onClick={() => onTriggerJob(occ.job)}
                        className="p-0.5 text-zv-muted hover:text-zv-primary cursor-pointer"
                        title={t('action.start')}
                      >
                        <IconPlayerPlay size={11} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onCreateAtSlot(slotLabel, anchorDate.getDay())}
                  className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-canvas px-2.5 py-0.5 text-[10.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer"
                >
                  <IconPlus size={11} />
                  <span>{t('schedule.calendar.scheduleHere')}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
