import { z } from 'zod';
import {
  isValidTimeZone,
  nextCronRun,
  nextWallClockRun,
  parseCronExpression,
} from './CronScheduleEngine.js';
import {
  isScheduleResolutionError,
  ScheduleResolutionError,
} from './ScheduleResolutionError.js';

export type NaturalScheduleKind = 'interval' | 'calendar_day' | 'calendar_week' | 'cron' | 'one_shot';

export type NaturalScheduleParseResult = {
  kind: NaturalScheduleKind;
  normalized: string;
  label: string;
  cron: string | null;
  intervalMs: number | null;
  localTime: string | null;
  weekday: number | null;
  targetTimestamp: string | null;
  timezone: string | null;
};

export interface LlmScheduleIntentResolver {
  resolveScheduleIntent(userPrompt: string): Promise<NaturalScheduleParseResult | null>;
}

let activeLlmResolver: LlmScheduleIntentResolver | null = null;

export function registerLlmScheduleResolver(resolver: LlmScheduleIntentResolver): void {
  activeLlmResolver = resolver;
}

/** Clears the process-wide resolver (used by tests to restore the no-resolver state). */
export function clearLlmScheduleResolver(): void {
  activeLlmResolver = null;
}

function mapCanonicalAliases(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) return input;
  const data = input as Record<string, unknown>;
  const kind = String(data.kind || '');
  if (kind === 'calendar_day' || kind === 'calendar_week') {
    const mapped: Record<string, unknown> = { ...data };
    if (mapped.targetHour === undefined && data.hour !== undefined) mapped.targetHour = data.hour;
    if (mapped.targetMinute === undefined && data.minute !== undefined) mapped.targetMinute = data.minute;
    if (kind === 'calendar_week' && mapped.targetWeekday === undefined && data.weekday !== undefined) {
      mapped.targetWeekday = data.weekday;
    }
    return mapped;
  }
  if (kind === 'one_shot' && !data.targetTimestamp && data.timestamp !== undefined) {
    return { ...data, targetTimestamp: data.timestamp };
  }
  return data;
}

const timezoneField = z.string().refine((value) => isValidTimeZone(value)).optional();

export const canonicalScheduleSchema = z.preprocess(
  mapCanonicalAliases,
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('interval'),
      intervalMs: z.number().positive(),
      timezone: timezoneField,
    }),
    z.object({
      kind: z.literal('calendar_day'),
      targetHour: z.number().int().min(0).max(23),
      targetMinute: z.number().int().min(0).max(59),
      timezone: timezoneField,
    }),
    z.object({
      kind: z.literal('calendar_week'),
      targetWeekday: z.number().int().min(0).max(7),
      targetHour: z.number().int().min(0).max(23),
      targetMinute: z.number().int().min(0).max(59),
      timezone: timezoneField,
    }),
    z.object({
      kind: z.literal('one_shot'),
      targetTimestamp: z.string().refine((value) => Number.isFinite(Date.parse(value))),
      timezone: timezoneField,
    }),
    z.object({
      kind: z.literal('cron'),
      cron: z.string().min(1).refine((value) => parseCronExpression(value) !== null),
      timezone: timezoneField,
    }),
  ]),
);

export type CanonicalScheduleInput = z.infer<typeof canonicalScheduleSchema>;

function withTimezone(base: Record<string, unknown>, timezone: string | undefined): string {
  return JSON.stringify(timezone ? { ...base, timezone } : base);
}

function buildParseResult(data: CanonicalScheduleInput): NaturalScheduleParseResult {
  const timezone = data.timezone || null;

  if (data.kind === 'interval') {
    return {
      kind: 'interval',
      normalized: withTimezone({ kind: 'interval', intervalMs: data.intervalMs }, timezone || undefined),
      label: `interval ${data.intervalMs}ms`,
      cron: null,
      intervalMs: data.intervalMs,
      localTime: null,
      weekday: null,
      targetTimestamp: null,
      timezone,
    };
  }

  if (data.kind === 'calendar_day') {
    const hh = String(data.targetHour).padStart(2, '0');
    const mm = String(data.targetMinute).padStart(2, '0');
    const localTime = `${hh}:${mm}`;
    return {
      kind: 'calendar_day',
      normalized: withTimezone(
        { kind: 'calendar_day', targetHour: data.targetHour, targetMinute: data.targetMinute },
        timezone || undefined,
      ),
      label: `calendar_day ${localTime}`,
      cron: `${data.targetMinute} ${data.targetHour} * * *`,
      intervalMs: 24 * 60 * 60 * 1000,
      localTime,
      weekday: null,
      targetTimestamp: null,
      timezone,
    };
  }

  if (data.kind === 'calendar_week') {
    const weekday = data.targetWeekday === 7 ? 0 : data.targetWeekday;
    const hh = String(data.targetHour).padStart(2, '0');
    const mm = String(data.targetMinute).padStart(2, '0');
    const localTime = `${hh}:${mm}`;
    return {
      kind: 'calendar_week',
      normalized: withTimezone(
        {
          kind: 'calendar_week',
          targetWeekday: data.targetWeekday,
          targetHour: data.targetHour,
          targetMinute: data.targetMinute,
        },
        timezone || undefined,
      ),
      label: `calendar_week ${weekday} ${localTime}`,
      cron: `${data.targetMinute} ${data.targetHour} * * ${weekday}`,
      intervalMs: 7 * 24 * 60 * 60 * 1000,
      localTime,
      weekday,
      targetTimestamp: null,
      timezone,
    };
  }

  if (data.kind === 'one_shot') {
    return {
      kind: 'one_shot',
      normalized: withTimezone({ kind: 'one_shot', targetTimestamp: data.targetTimestamp }, timezone || undefined),
      label: `one_shot ${data.targetTimestamp}`,
      cron: null,
      intervalMs: null,
      localTime: null,
      weekday: null,
      targetTimestamp: data.targetTimestamp,
      timezone,
    };
  }

  return {
    kind: 'cron',
    normalized: withTimezone({ kind: 'cron', cron: data.cron }, timezone || undefined),
    label: 'cron',
    cron: data.cron,
    intervalMs: null,
    localTime: null,
    weekday: null,
    targetTimestamp: null,
    timezone,
  };
}

export function parseCanonicalSchedule(rawInput: string): NaturalScheduleParseResult | null {
  if (!rawInput) return null;
  const trimmed = rawInput.trim();
  if (trimmed.charAt(0) !== '{' || trimmed.charAt(trimmed.length - 1) !== '}') {
    return null;
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return null;
  }

  const result = canonicalScheduleSchema.safeParse(data);
  if (!result.success) return null;
  return buildParseResult(result.data);
}

export function parseNaturalSchedule(rawInput: string, _now: Date = new Date()): NaturalScheduleParseResult | null {
  return parseCanonicalSchedule(rawInput);
}

export async function parseNaturalScheduleAsync(
  rawInput: string,
  resolver?: LlmScheduleIntentResolver,
): Promise<NaturalScheduleParseResult | null> {
  const directCanonical = parseCanonicalSchedule(rawInput);
  if (directCanonical) return directCanonical;

  const activeResolver = resolver || activeLlmResolver;
  if (!activeResolver) {
    throw new ScheduleResolutionError('no-resolver', rawInput);
  }

  let resolved: NaturalScheduleParseResult | null;
  try {
    resolved = await activeResolver.resolveScheduleIntent(rawInput);
  } catch (error: unknown) {
    if (isScheduleResolutionError(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new ScheduleResolutionError('resolver-failed', rawInput, `Schedule resolver failed: ${message}`);
  }

  if (!resolved || typeof resolved.kind !== 'string') {
    throw new ScheduleResolutionError('unresolved', rawInput);
  }
  return resolved;
}

export function nextRunFromNaturalSchedule(
  parsed: NaturalScheduleParseResult,
  fromDate: Date = new Date(),
  timeZone?: string,
): Date | null {
  const zone = timeZone ?? parsed.timezone ?? undefined;

  if (parsed.kind === 'interval' && parsed.intervalMs) {
    return new Date(fromDate.getTime() + parsed.intervalMs);
  }

  if (parsed.kind === 'calendar_day' && parsed.localTime) {
    const parts = parsed.localTime.split(':');
    const hour = Number(parts[0]);
    const minute = Number(parts[1]);
    return nextWallClockRun({ hour, minute, weekday: null }, fromDate, zone);
  }

  if (parsed.kind === 'calendar_week' && parsed.localTime && parsed.weekday !== null) {
    const parts = parsed.localTime.split(':');
    const hour = Number(parts[0]);
    const minute = Number(parts[1]);
    return nextWallClockRun({ hour, minute, weekday: parsed.weekday }, fromDate, zone);
  }

  if (parsed.kind === 'one_shot' && parsed.targetTimestamp) {
    const target = new Date(parsed.targetTimestamp);
    return Number.isNaN(target.getTime()) ? null : target;
  }

  if (parsed.kind === 'cron' && parsed.cron) {
    return nextCronRun(parsed.cron, fromDate, zone);
  }

  return null;
}
