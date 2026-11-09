import { describe, expect, it } from 'vitest'
import {
  calendarBucket,
  DAY,
  fmtMonth,
  fmtMonthYear,
  formatAgo,
  HOUR,
  MINUTE,
  nominalDayStart,
  SECOND,
  sessionBucketLabel
} from './time'

const DURATION_LABELS = {
  ageNow: 'now',
  ageSeconds: (s: number) => `${s}s ago`,
  ageMinutes: (m: number) => `${m}m ago`,
  ageHours: (h: number) => `${h}h ago`,
  ageDays: (d: number) => `${d}d ago`
}

const BASELINE_EPOCH = 1_000 * DAY
const getRelativeAgo = (delta: number) => formatAgo(BASELINE_EPOCH - delta, DURATION_LABELS, BASELINE_EPOCH)

describe('formatAgo Relative Duration Formatter', () => {
  it('renders "now" for durations under two seconds and scales to seconds thereafter', () => {
    expect(getRelativeAgo(0)).toBe('now')
    expect(getRelativeAgo(1.5 * SECOND)).toBe('now')
    expect(getRelativeAgo(5 * SECOND)).toBe('5s ago')
  })

  it('partitions into floored, coarse temporal units', () => {
    expect(getRelativeAgo(3 * MINUTE)).toBe('3m ago')
    expect(getRelativeAgo(2 * HOUR + 59 * MINUTE)).toBe('2h ago')
    expect(getRelativeAgo(5 * DAY)).toBe('5d ago')
  })

  it('clamps future event timestamps safely to "now"', () => {
    expect(getRelativeAgo(-HOUR)).toBe('now')
  })
})

const THURSDAY_NOON_EPOCH = new Date(2026, 5, 18, 12, 0, 0).getTime()

const dateToSeconds = (year: number, month: number, day: number, hour = 10) =>
  Math.floor(new Date(year, month, day, hour, 0, 0).getTime() / 1000)

describe('nominalDayStart Boundary Rollover', () => {
  it('preserves nighttime activity before 4 AM within preceding day cluster', () => {
    expect(nominalDayStart(new Date(2026, 5, 20, 1, 30).getTime())).toBe(new Date(2026, 5, 19).getTime())
    expect(nominalDayStart(new Date(2026, 5, 20, 4, 30).getTime())).toBe(new Date(2026, 5, 20).getTime())
  })
})

describe('calendarBucket Temporal Partitioning', () => {
  const MONDAY_WEEK_START = 1

  const getBucketKindAt = (year: number, month: number, day: number, hour = 10) =>
    calendarBucket(dateToSeconds(year, month, day, hour), THURSDAY_NOON_EPOCH, MONDAY_WEEK_START).kind

  it('classifies same-day and future points into the today partition', () => {
    expect(getBucketKindAt(2026, 5, 18, 5)).toBe('today')
    expect(getBucketKindAt(2026, 5, 18, 23)).toBe('today')
    expect(getBucketKindAt(2026, 5, 19)).toBe('today')
  })

  it('associates early morning hours with the previous working day', () => {
    expect(getBucketKindAt(2026, 5, 18, 1)).toBe('yesterday')

    const earlyMorningEpoch = new Date(2026, 5, 19, 0, 58).getTime()
    expect(calendarBucket(dateToSeconds(2026, 5, 18, 23), earlyMorningEpoch, MONDAY_WEEK_START).kind).toBe('today')
    expect(calendarBucket(dateToSeconds(2026, 5, 18, 10), earlyMorningEpoch, MONDAY_WEEK_START).kind).toBe('today')
    expect(calendarBucket(dateToSeconds(2026, 5, 17, 15), earlyMorningEpoch, MONDAY_WEEK_START).kind).toBe('yesterday')
  })

  it('coarsens ranges progressively from yesterday to month and multi-year', () => {
    expect(getBucketKindAt(2026, 5, 17)).toBe('yesterday')
    expect(getBucketKindAt(2026, 5, 16)).toBe('thisWeek')
    expect(getBucketKindAt(2026, 5, 15)).toBe('thisWeek')
    expect(getBucketKindAt(2026, 5, 14)).toBe('lastWeek')
    expect(getBucketKindAt(2026, 5, 8)).toBe('lastWeek')
    expect(getBucketKindAt(2026, 5, 7)).toBe('thisMonth')
    expect(getBucketKindAt(2026, 5, 1)).toBe('thisMonth')
    expect(getBucketKindAt(2026, 4, 28)).toBe('month')
    expect(getBucketKindAt(2025, 11, 3)).toBe('monthYear')
  })

  it('honors Sunday as explicit calendar week origin', () => {
    expect(calendarBucket(dateToSeconds(2026, 5, 14), THURSDAY_NOON_EPOCH, 0).kind).toBe('thisWeek')
    expect(calendarBucket(dateToSeconds(2026, 5, 13), THURSDAY_NOON_EPOCH, 0).kind).toBe('lastWeek')
  })

  it('groups items within same calendar month and separates cross-year collisions', () => {
    expect(calendarBucket(dateToSeconds(2026, 2, 3), THURSDAY_NOON_EPOCH, MONDAY_WEEK_START).key).toBe('m-2026-2')
    expect(calendarBucket(dateToSeconds(2026, 2, 20), THURSDAY_NOON_EPOCH, MONDAY_WEEK_START).key).toBe('m-2026-2')
    expect(calendarBucket(dateToSeconds(2025, 2, 3), THURSDAY_NOON_EPOCH, MONDAY_WEEK_START).key).toBe('my-2025-2')
  })
})

describe('sessionBucketLabel i18n Presentation Renderer', () => {
  const LOCALIZED_BUCKET_TITLES = {
    lastWeek: 'Last week',
    thisMonth: 'Earlier this month',
    thisWeek: 'Earlier this week',
    today: 'Earlier today',
    yesterday: 'Yesterday'
  }

  const renderLabel = (year: number, month: number, day: number) =>
    sessionBucketLabel(calendarBucket(dateToSeconds(year, month, day), THURSDAY_NOON_EPOCH, 1), LOCALIZED_BUCKET_TITLES)

  it('renders configured labels for designated relative buckets', () => {
    expect(renderLabel(2026, 5, 18)).toBe('Earlier today')
    expect(renderLabel(2026, 5, 17)).toBe('Yesterday')
    expect(renderLabel(2026, 5, 16)).toBe('Earlier this week')
    expect(renderLabel(2026, 5, 10)).toBe('Last week')
    expect(renderLabel(2026, 5, 2)).toBe('Earlier this month')
  })

  it('formats month and prior-year buckets dynamically through Intl standard engines', () => {
    const monthPartition = calendarBucket(dateToSeconds(2026, 2, 3), THURSDAY_NOON_EPOCH, 1)
    if (monthPartition.kind !== 'month') {
      throw new Error(`Unexpected partition type: ${monthPartition.kind}`)
    }
    expect(sessionBucketLabel(monthPartition, LOCALIZED_BUCKET_TITLES)).toBe(fmtMonth.format(monthPartition.at))

    const historicalYearPartition = calendarBucket(dateToSeconds(2025, 11, 3), THURSDAY_NOON_EPOCH, 1)
    if (historicalYearPartition.kind !== 'monthYear') {
      throw new Error(`Unexpected partition type: ${historicalYearPartition.kind}`)
    }
    expect(sessionBucketLabel(historicalYearPartition, LOCALIZED_BUCKET_TITLES)).toBe(
      fmtMonthYear.format(historicalYearPartition.at)
    )
  })
})
