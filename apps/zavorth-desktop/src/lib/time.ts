/**
 * Zavorth Temporal & Chrono Utilities.
 * Unified DateTime formatting, relative time calculation, and activity bucket partitioning.
 */

export const SECOND = 1_000
export const MINUTE = 60_000
export const HOUR = 3_600_000
export const DAY = 86_400_000

// Cached Intl Formatters for performance
export const fmtClock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export const fmtDayTime = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  month: 'short'
})

export const fmtDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export const fmtDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const fmtMonth = new Intl.DateTimeFormat(undefined, { month: 'long' })
export const fmtMonthYear = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })

export function relativeTime(targetTimestamp: number, currentTimestamp = Date.now()): string {
  const delta = targetTimestamp - currentTimestamp
  const absoluteDelta = Math.abs(delta)
  const direction = delta < 0 ? -1 : 1

  if (absoluteDelta < MINUTE) {
    return relativeFormatter.format(direction * Math.round(absoluteDelta / SECOND), 'second')
  }
  if (absoluteDelta < HOUR) {
    return relativeFormatter.format(direction * Math.round(absoluteDelta / MINUTE), 'minute')
  }
  if (absoluteDelta < DAY) {
    return relativeFormatter.format(direction * Math.round(absoluteDelta / HOUR), 'hour')
  }
  return relativeFormatter.format(direction * Math.round(absoluteDelta / DAY), 'day')
}

export type SessionBucketKind = 'lastWeek' | 'month' | 'monthYear' | 'thisMonth' | 'thisWeek' | 'today' | 'yesterday'

export interface SessionBucket {
  at: number
  key: string
  kind: SessionBucketKind
}

export interface SessionBucketLabels {
  lastWeek: string
  thisMonth: string
  thisWeek: string
  today: string
  yesterday: string
}

export function startOfLocalDay(epochMs: number): number {
  const d = new Date(epochMs)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export const DAY_ROLLOVER_HOUR = 4

export function nominalDayStart(epochMs: number): number {
  return startOfLocalDay(epochMs - DAY_ROLLOVER_HOUR * HOUR)
}

export function localeWeekStartDay(): number {
  try {
    const localeObj = new Intl.Locale(new Intl.DateTimeFormat().resolvedOptions().locale)
    const weekMetadata = (localeObj as { getWeekInfo?: () => { firstDay?: number }; weekInfo?: { firstDay?: number } })
    const day = (weekMetadata.getWeekInfo?.() ?? weekMetadata.weekInfo)?.firstDay
    return typeof day === 'number' ? day % 7 : 1
  } catch {
    return 1
  }
}

export function startOfLocalWeek(epochMs: number, weekStartsOn: number): number {
  const d = new Date(startOfLocalDay(epochMs))
  const offset = (d.getDay() - weekStartsOn + 7) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset).getTime()
}

export function calendarBucket(
  unixSeconds: number,
  currentMs = Date.now(),
  startDayOfWeek = localeWeekStartDay()
): SessionBucket {
  const sessionDayNominal = nominalDayStart(unixSeconds * SECOND)
  const todayNominal = nominalDayStart(currentMs)
  const daysDifference = Math.round((todayNominal - sessionDayNominal) / DAY)

  if (daysDifference <= 0) {
    return { at: sessionDayNominal, key: 'today', kind: 'today' }
  }
  if (daysDifference === 1) {
    return { at: sessionDayNominal, key: 'yesterday', kind: 'yesterday' }
  }

  const thisWeekStart = startOfLocalWeek(todayNominal, startDayOfWeek)
  if (sessionDayNominal >= thisWeekStart) {
    return { at: sessionDayNominal, key: 'this-week', kind: 'thisWeek' }
  }

  const prevWeekRef = new Date(thisWeekStart)
  const lastWeekStart = new Date(prevWeekRef.getFullYear(), prevWeekRef.getMonth(), prevWeekRef.getDate() - 7).getTime()
  if (sessionDayNominal >= lastWeekStart) {
    return { at: sessionDayNominal, key: 'last-week', kind: 'lastWeek' }
  }

  const sessionDate = new Date(sessionDayNominal)
  const nowDate = new Date(todayNominal)
  const inCurrentYear = sessionDate.getFullYear() === nowDate.getFullYear()

  if (inCurrentYear && sessionDate.getMonth() === nowDate.getMonth()) {
    return { at: sessionDayNominal, key: 'this-month', kind: 'thisMonth' }
  }

  const monthYearKey = `${sessionDate.getFullYear()}-${sessionDate.getMonth()}`
  return inCurrentYear
    ? { at: sessionDayNominal, key: `m-${monthYearKey}`, kind: 'month' }
    : { at: sessionDayNominal, key: `my-${monthYearKey}`, kind: 'monthYear' }
}

export function sessionBucketLabel(bucket: SessionBucket, localizedLabels: SessionBucketLabels): string {
  switch (bucket.kind) {
    case 'today':
      return localizedLabels.today
    case 'yesterday':
      return localizedLabels.yesterday
    case 'thisWeek':
      return localizedLabels.thisWeek
    case 'lastWeek':
      return localizedLabels.lastWeek
    case 'thisMonth':
      return localizedLabels.thisMonth
    case 'month':
      return fmtMonth.format(bucket.at)
    case 'monthYear':
      return fmtMonthYear.format(bucket.at)
  }
}

export type ElapsedUnit = 'day' | 'hour' | 'minute' | 'second'

export function coarseElapsed(durationMs: number): { unit: ElapsedUnit; value: number } {
  const boundedMs = Math.max(0, durationMs)
  if (boundedMs >= DAY) {
    return { unit: 'day', value: Math.floor(boundedMs / DAY) }
  }
  if (boundedMs >= HOUR) {
    return { unit: 'hour', value: Math.floor(boundedMs / HOUR) }
  }
  if (boundedMs >= MINUTE) {
    return { unit: 'minute', value: Math.floor(boundedMs / MINUTE) }
  }
  return { unit: 'second', value: Math.floor(boundedMs / SECOND) }
}

export interface AgoLabels {
  ageNow: string
  ageSeconds: (seconds: number) => string
  ageMinutes: (minutes: number) => string
  ageHours: (hours: number) => string
  ageDays: (days: number) => string
}

export function formatAgo(targetTimestamp: number, labelCatalog: AgoLabels, currentMs = Date.now()): string {
  const { unit, value } = coarseElapsed(currentMs - targetTimestamp)
  if (unit === 'second') {
    return value < 2 ? labelCatalog.ageNow : labelCatalog.ageSeconds(value)
  }
  const formatters = {
    day: labelCatalog.ageDays,
    hour: labelCatalog.ageHours,
    minute: labelCatalog.ageMinutes
  }
  return formatters[unit](value)
}
