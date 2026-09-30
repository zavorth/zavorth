export type ParsedCronExpression = {
  minuteRule: string;
  hourRule: string;
  dayOfMonthRule: string;
  monthRule: string;
  dayOfWeekRule: string;
};

export type ZonedDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

const MAX_SCAN_DAYS = 8 * 366;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone?: string): Intl.DateTimeFormat {
  const key = timeZone || '';
  const cached = formatterCache.get(key);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || undefined,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  formatterCache.set(key, formatter);
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || !timeZone.trim()) return false;
  try {
    partsFormatter(timeZone);
    return true;
  } catch {
    formatterCache.delete(timeZone);
    return false;
  }
}

export function zonedParts(instant: Date, timeZone?: string): ZonedDateParts {
  const parts = partsFormatter(timeZone).formatToParts(instant);
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
    else if (part.type === 'hour') hour = Number(part.value) % 24;
    else if (part.type === 'minute') minute = Number(part.value);
    else if (part.type === 'second') second = Number(part.value);
  }
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: new Date(asUtc).getUTCDay(),
  };
}

export function parseCronExpression(expression: string): ParsedCronExpression | null {
  const normalized = String(expression || '')
    .trim()
    .split('\t')
    .join(' ')
    .split('\n')
    .join(' ')
    .split('\r')
    .join(' ');
  const fields = normalized.split(' ').filter((field) => field.length > 0);
  if (fields.length !== 5) return null;
  return {
    minuteRule: fields[0],
    hourRule: fields[1],
    dayOfMonthRule: fields[2],
    monthRule: fields[3],
    dayOfWeekRule: fields[4],
  };
}

function fieldMatches(rule: string, value: number, min: number, max: number): boolean {
  if (rule === '*') return true;

  if (rule.startsWith('*/')) {
    const step = Number.parseInt(rule.slice(2), 10);
    if (Number.isNaN(step) || step <= 0) return false;
    return value % step === 0;
  }

  if (rule.includes(',')) {
    return rule.split(',').some((sub) => fieldMatches(sub.trim(), value, min, max));
  }

  if (rule.includes('-')) {
    const segments = rule.split('-');
    const start = Number.parseInt(segments[0], 10);
    const end = Number.parseInt(segments[1], 10);
    if (Number.isNaN(start) || Number.isNaN(end)) return false;
    return value >= start && value <= end;
  }

  const target = Number.parseInt(rule, 10);
  if (Number.isNaN(target)) return false;

  if (max === 7 && (target === 7 || target === 0)) {
    return value === 0 || value === 7;
  }

  return value === target;
}

function localParts(date: Date): ZonedDateParts {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
    weekday: date.getDay(),
  };
}

export function cronMatches(expression: string, date: Date, timeZone?: string): boolean {
  const cron = parseCronExpression(expression);
  if (!cron) return false;
  const parts = timeZone ? zonedParts(date, timeZone) : localParts(date);
  return (
    fieldMatches(cron.minuteRule, parts.minute, 0, 59) &&
    fieldMatches(cron.hourRule, parts.hour, 0, 23) &&
    fieldMatches(cron.dayOfMonthRule, parts.day, 1, 31) &&
    fieldMatches(cron.monthRule, parts.month, 1, 12) &&
    fieldMatches(cron.dayOfWeekRule, parts.weekday, 0, 7)
  );
}

function timeZoneOffsetMs(instant: Date, timeZone?: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncated = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

function zonedTimeToUtc(
  target: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone?: string,
): Date | null {
  const guess = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, 0, 0);
  const offsets = new Set<number>([
    timeZoneOffsetMs(new Date(guess - 86_400_000), timeZone),
    timeZoneOffsetMs(new Date(guess), timeZone),
    timeZoneOffsetMs(new Date(guess + 86_400_000), timeZone),
  ]);
  const candidates: number[] = [];
  for (const offset of offsets) {
    const candidate = guess - offset;
    const wall = zonedParts(new Date(candidate), timeZone);
    if (
      wall.year === target.year &&
      wall.month === target.month &&
      wall.day === target.day &&
      wall.hour === target.hour &&
      wall.minute === target.minute
    ) {
      candidates.push(candidate);
    }
  }
  if (candidates.length === 0) return null;
  return new Date(Math.min(...candidates));
}

function calendarDateAt(start: ZonedDateParts, dayOffset: number): { year: number; month: number; day: number; weekday: number } {
  const date = new Date(Date.UTC(start.year, start.month - 1, start.day + dayOffset));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

export function nextCronRun(expression: string, fromDate: Date, timeZone?: string): Date | null {
  const cron = parseCronExpression(expression);
  if (!cron) return null;
  const start = timeZone ? zonedParts(fromDate, timeZone) : localParts(fromDate);

  for (let dayOffset = 0; dayOffset <= MAX_SCAN_DAYS; dayOffset += 1) {
    const date = calendarDateAt(start, dayOffset);
    if (!fieldMatches(cron.monthRule, date.month, 1, 12)) continue;
    if (!fieldMatches(cron.dayOfMonthRule, date.day, 1, 31)) continue;
    if (!fieldMatches(cron.dayOfWeekRule, date.weekday, 0, 7)) continue;

    for (let hour = 0; hour <= 23; hour += 1) {
      if (!fieldMatches(cron.hourRule, hour, 0, 23)) continue;
      for (let minute = 0; minute <= 59; minute += 1) {
        if (!fieldMatches(cron.minuteRule, minute, 0, 59)) continue;
        const candidate = zonedTimeToUtc(
          { year: date.year, month: date.month, day: date.day, hour, minute },
          timeZone,
        );
        if (candidate && candidate.getTime() > fromDate.getTime()) {
          return candidate;
        }
      }
    }
  }
  return null;
}

export function nextWallClockRun(
  target: { hour: number; minute: number; weekday: number | null },
  fromDate: Date,
  timeZone?: string,
): Date | null {
  const start = timeZone ? zonedParts(fromDate, timeZone) : localParts(fromDate);

  for (let dayOffset = 0; dayOffset <= MAX_SCAN_DAYS; dayOffset += 1) {
    const date = calendarDateAt(start, dayOffset);
    if (target.weekday !== null && date.weekday !== target.weekday) continue;
    const candidate = zonedTimeToUtc(
      { year: date.year, month: date.month, day: date.day, hour: target.hour, minute: target.minute },
      timeZone,
    );
    if (candidate && candidate.getTime() > fromDate.getTime()) {
      return candidate;
    }
  }
  return null;
}
