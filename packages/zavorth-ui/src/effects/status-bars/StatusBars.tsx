import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
} from 'react';
import {
  formatDuration,
  getDayStatus,
  getDayUptime,
  summarizeDays,
  type StatusDay,
  type StatusLevel,
} from './status-bars-model';
import { useAnimatedNumber } from './use-animated-number';
import { useTranslator } from '../../i18n/react';

const LEVEL_WORD: Record<StatusLevel, string> = {
  up: 'Operational',
  degraded: 'Degraded',
  down: 'Outage',
  none: 'No data',
};

const LEVEL_HEADLINE: Record<StatusLevel, string> = {
  up: 'All systems operational',
  degraded: 'Degraded performance',
  down: 'Service outage',
  none: 'No status yet',
};

export interface StatusBarsProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** One entry per day, oldest first. The last entry is today. */
  readonly days?: readonly StatusDay[];
  /** Name of the service being tracked. */
  readonly label: string;
  /** Forces the headline level instead of reading it from the last day. */
  readonly current?: StatusLevel;
  /** Most days to show. Narrow containers step down to 60, then 30. */
  readonly maxDays?: number;
  /** Narrowest a bar may draw, in pixels, before fewer days are shown. */
  readonly minBarWidth?: number;
  /** Hides the header and footer for dense lists. */
  readonly compact?: boolean;
  readonly loading?: boolean;
  /** Locale for dates and percentages. Defaults to the browser. */
  readonly locale?: string;
}

/**
 * A daily uptime strip: one bar per day, coloured by the worst level of that
 * day, with a tooltip that follows the pointer and the keyboard.
 */
export function StatusBars({
  days = [],
  label,
  current,
  maxDays = 90,
  minBarWidth = 3,
  compact = false,
  loading = false,
  locale,
  className,
  ...rest
}: StatusBarsProps): ReactElement {
  const uid = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const t = useTranslator();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [keyboard, setKeyboard] = useState(false);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const gap = 2;
  const fits = width > 0 ? Math.floor((width + gap) / (minBarWidth + gap)) : maxDays;
  const count = useMemo(
    () => [maxDays, 60, 30].filter((n) => n <= maxDays).find((n) => n <= fits) ?? Math.max(1, fits),
    [fits, maxDays],
  );

  const shown = useMemo<readonly StatusDay[]>(() => {
    const tail = days.slice(-count);
    // Pad the front so a young service still reads as a full range.
    const pad = Array.from(
      { length: Math.max(0, count - tail.length) },
      (): StatusDay => ({ date: '', status: 'none' }),
    );
    return [...pad, ...tail];
  }, [count, days]);

  const summary = useMemo(() => summarizeDays(days), [days]);
  const headline = current ?? summary.current;
  const animatedUptime = useAnimatedNumber(summary.uptime, !loading);

  const percentFormat = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    [locale],
  );
  const shortDate = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    [locale],
  );
  const longDate = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );

  const asDate = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
  const asPercent = (value: number): string => `${percentFormat.format(Math.floor(value * 100) / 100)}%`;

  const describe = (day: StatusDay): string => {
    if (!day.date) return LEVEL_WORD.none;
    const level = getDayStatus(day);
    const parts = [longDate.format(asDate(day.date)), LEVEL_WORD[level]];
    if (level !== 'none') parts.push(`${asPercent(getDayUptime(day))} uptime`);
    for (const incident of day.incidents ?? []) {
      parts.push(incident.minutes ? `${incident.title} for ${formatDuration(incident.minutes)}` : incident.title);
    }
    return parts.join(', ');
  };

  const activeIndex = active;
  const tipDay = activeIndex !== null ? shown[activeIndex] : undefined;
  const firstDay = shown[0];

  return (
    <div
      data-slot="status-bars"
      className={['zv-status-bars', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {!compact ? (
        <div className="zv-status-bars__header">
          <span className="zv-status-bars__label">{label}</span>
          <span className="zv-status-bars__headline" data-status={loading ? 'none' : headline}>
            <span className="zv-status-bars__dot" aria-hidden="true" />
            {loading ? 'Checking…' : LEVEL_HEADLINE[headline]}
          </span>
        </div>
      ) : null}

      <div ref={wrapRef} className="zv-status-bars__wrap">
        <div
          className="zv-status-bars__strip"
          role="group"
          aria-label={`${label}${animatedUptime !== null ? `, ${asPercent(animatedUptime)} uptime` : ''}`}
          aria-describedby={keyboard ? `${uid}-live` : undefined}
          tabIndex={loading ? -1 : 0}
          data-hovering={activeIndex !== null ? 'true' : undefined}
          onPointerLeave={() => {
            setActive(null);
            setKeyboard(false);
          }}
          onKeyDown={(event) => {
            if (loading) return;
            const last = shown.length - 1;
            const from = activeIndex ?? last;
            const to =
              event.key === 'ArrowLeft'
                ? Math.max(0, from - 1)
                : event.key === 'ArrowRight'
                  ? Math.min(last, from + 1)
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? last
                      : null;
            if (to === null) return;
            event.preventDefault();
            setKeyboard(true);
            setActive(to);
          }}
          onFocus={(event) => {
            if (!event.currentTarget.matches(':focus-visible') || loading) return;
            setKeyboard(true);
            setActive(activeIndex ?? shown.length - 1);
          }}
          onBlur={() => {
            setActive(null);
            setKeyboard(false);
          }}
        >
          {shown.map((day, index) => {
            const level = day.date ? getDayStatus(day) : 'none';
            return (
              <span
                key={day.date || `pad-${index}`}
                className="zv-status-bars__day"
                data-status={level}
                data-active={activeIndex === index ? 'true' : undefined}
                aria-hidden="true"
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse' && !loading) setActive(index);
                }}
              />
            );
          })}
        </div>

        {tipDay && activeIndex !== null && !loading ? (
          <div
            className="zv-status-bars__tooltip"
            style={{ left: `${((activeIndex + 0.5) / shown.length) * 100}%` }}
            aria-hidden="true"
          >
            <div className="zv-status-bars__tooltip-card">
              <div className="zv-status-bars__tooltip-head">
                <span>{tipDay.date ? shortDate.format(asDate(tipDay.date)) : 'Before tracking'}</span>
                {getDayStatus(tipDay) !== 'none' ? (
                  <span className="zv-status-bars__tooltip-value">{asPercent(getDayUptime(tipDay))}</span>
                ) : null}
              </div>
              <div className="zv-status-bars__tooltip-line">
                <span className="zv-status-bars__dot" data-status={getDayStatus(tipDay)} aria-hidden="true" />
                {LEVEL_WORD[getDayStatus(tipDay)]}
                {(tipDay.downtime ?? 0) > 0 && !tipDay.incidents?.length ? (
                  <span className="zv-status-bars__tooltip-muted">· {formatDuration(tipDay.downtime ?? 0)} down</span>
                ) : null}
              </div>
              {tipDay.incidents?.map((incident, index) => (
                <div key={index} className="zv-status-bars__tooltip-incident">
                  {incident.title}
                  {incident.minutes ? (
                    <span className="zv-status-bars__tooltip-muted"> · {formatDuration(incident.minutes)}</span>
                  ) : null}
                </div>
              ))}
              {getDayStatus(tipDay) === 'up' && !tipDay.incidents?.length ? (
                <div className="zv-status-bars__tooltip-muted">No incidents</div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {!compact ? (
        <div className="zv-status-bars__footer">
          <span className="zv-status-bars__footer-date">
            {firstDay && firstDay.date ? shortDate.format(asDate(firstDay.date)) : `${count} days ago`}
          </span>
          <span className="zv-status-bars__rule" aria-hidden="true" />
          <span className="zv-status-bars__uptime">
            {loading ? 'Loading…' : animatedUptime === null ? 'No data yet' : `${asPercent(animatedUptime)} uptime`}
          </span>
          <span className="zv-status-bars__rule" aria-hidden="true" />
          <span>{t('schedule.calendar.today')}</span>
        </div>
      ) : null}

      <span id={`${uid}-live`} className="zv-status-bars__live" aria-live="polite">
        {keyboard && tipDay ? describe(tipDay) : ''}
      </span>
    </div>
  );
}
