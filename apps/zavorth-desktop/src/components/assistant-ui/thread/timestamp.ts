import { fmtClock, fmtDayTime } from '@/lib/time'

const timelineClockFormatter = new Intl.DateTimeFormat(undefined, {
  fractionalSecondDigits: 3,
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit'
})

function parseTimelineEpochSeconds(seconds: number | undefined): Date | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null
  }

  const resultDate = new Date(seconds * 1000)
  return Number.isNaN(resultDate.getTime()) ? null : resultDate
}

export function formatTimelineTimestamp(seconds: number | undefined): string {
  const targetDate = parseTimelineEpochSeconds(seconds)
  return targetDate ? timelineClockFormatter.format(targetDate) : ''
}

export function formatTimelineRange(start: number | undefined, end: number | undefined): string {
  const startStr = formatTimelineTimestamp(start)
  if (!startStr) {
    return ''
  }

  const endStr = formatTimelineTimestamp(end)
  return endStr ? `${startStr} → ${endStr}` : startStr
}

function computeMidnightTimestamp(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function formatMessageTimestamp(
  value: Date | string | number | undefined,
  labels: { today: (time: string) => string; yesterday: (time: string) => string }
): string {
  if (!value) {
    return ''
  }

  const parsedDate = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsedDate.getTime())) {
    return ''
  }

  const daysElapsed = Math.round((computeMidnightTimestamp(new Date()) - computeMidnightTimestamp(parsedDate)) / 86_400_000)

  if (daysElapsed === 0) {
    return labels.today(fmtClock.format(parsedDate))
  }

  if (daysElapsed === 1) {
    return labels.yesterday(fmtClock.format(parsedDate))
  }

  return fmtDayTime.format(parsedDate)
}
