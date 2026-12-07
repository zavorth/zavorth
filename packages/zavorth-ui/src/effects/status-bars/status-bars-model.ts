/** One day of a service status strip. */

export const DAY_MS = 86_400_000;
export const MINUTES_PER_DAY = 1440;

export type StatusLevel = 'up' | 'degraded' | 'down' | 'none';

export interface StatusIncident {
  readonly title: string;
  /** How long it lasted, in minutes. */
  readonly minutes?: number | undefined;
  readonly status?: 'degraded' | 'down' | undefined;
}

export interface StatusDay {
  /** ISO date, for example `2026-09-21`. Empty means no data for that slot. */
  readonly date: string;
  /** Overrides the level derived from the minutes below. */
  readonly status?: StatusLevel | undefined;
  /** Minutes of full outage. Counts against uptime. */
  readonly downtime?: number | undefined;
  /** Minutes of degraded service. Shown, but does not count against uptime. */
  readonly degraded?: number | undefined;
  /** Overrides the day's uptime percentage (0–100). */
  readonly uptime?: number | undefined;
  readonly incidents?: readonly StatusIncident[] | undefined;
}

/** Converts an instant to its UTC calendar date. */
export function toIsoDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** Reads an ISO calendar date as UTC midnight. */
export function parseIsoDate(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
}

/**
 * Builds one entry per UTC day from `from` to `to`, inclusive.
 * Days without an entry count as operational.
 */
export function fillStatusDays(
  from: string,
  to: string,
  entries: readonly StatusDay[] = [],
): StatusDay[] {
  const byDate = new Map(entries.map((entry) => [entry.date, entry] as const));
  const days: StatusDay[] = [];
  const end = parseIsoDate(to);
  for (let time = parseIsoDate(from); time <= end; time += DAY_MS) {
    const date = toIsoDate(time);
    days.push(byDate.get(date) ?? { date });
  }
  return days;
}

export function getDayStatus(day: StatusDay): StatusLevel {
  if (day.status) return day.status;
  if ((day.downtime ?? 0) > 0) return 'down';
  if ((day.degraded ?? 0) > 0) return 'degraded';
  return 'up';
}

export function getDayUptime(day: StatusDay): number {
  if (typeof day.uptime === 'number') return day.uptime;
  return Math.max(0, 100 - ((day.downtime ?? 0) / MINUTES_PER_DAY) * 100);
}

/** `45m`, `2h`, `1h 20m` — short enough for a tooltip. */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
}

export interface StatusSummary {
  /** Mean uptime of the measured days, or `null` when there is nothing to measure. */
  readonly uptime: number | null;
  /** Level of the last day. */
  readonly current: StatusLevel;
}

export function summarizeDays(days: readonly StatusDay[]): StatusSummary {
  const measured = days.filter((day) => day.date.length > 0 && getDayStatus(day) !== 'none');
  const uptime = measured.length
    ? measured.reduce((sum, day) => sum + getDayUptime(day), 0) / measured.length
    : null;
  const last = days.length ? days[days.length - 1] : undefined;
  return { uptime, current: last ? getDayStatus(last) : 'none' };
}
