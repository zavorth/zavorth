import { type SidebarSessionEntry } from '@/lib/session-branch-tree'
import {
  calendarBucket,
  HOUR,
  localeWeekStartDay,
  MINUTE,
  SECOND,
  type SessionBucket
} from '@/lib/time'

export type SidebarListRow =
  | { bucket: SessionBucket; key: string; kind: 'divider' }
  | { entry: SidebarSessionEntry; kind: 'session' }
  | { key: string; kind: 'divider'; label: string }

const extractEntryTimestampMs = (item: SidebarSessionEntry): number =>
  (item.session.last_active || item.session.started_at || 0) * SECOND

const DESIRED_HEAD_CLUSTER_SIZE = 5
const MINIMUM_SESSION_PAUSE_MS = 30 * MINUTE
const MAXIMUM_SESSION_GAP_MS = 8 * HOUR

function determineHeadRunCutoffTimestamp(
  items: readonly SidebarSessionEntry[],
  currentMomentMs: number,
  firstDayOfWeek: number
): number {
  const descendingTimestamps = items
    .filter(entry => !entry.branchStem)
    .map(extractEntryTimestampMs)
    .sort((a, b) => b - a)

  let selectedIndex = -1
  let closestDisparityScore = Number.POSITIVE_INFINITY
  let didSequenceTerminate = false

  for (let idx = 1; idx < descendingTimestamps.length; idx += 1) {
    const elapsedInterval = descendingTimestamps[idx - 1] - descendingTimestamps[idx]
    const isBoundaryBreak = elapsedInterval > MAXIMUM_SESSION_GAP_MS

    if (elapsedInterval >= MINIMUM_SESSION_PAUSE_MS || isBoundaryBreak) {
      const disparity = Math.abs(Math.log(idx / DESIRED_HEAD_CLUSTER_SIZE))

      if (disparity < closestDisparityScore) {
        closestDisparityScore = disparity
        selectedIndex = idx
        didSequenceTerminate = isBoundaryBreak
      }
    }

    if (isBoundaryBreak) {
      break
    }
  }

  if (selectedIndex === -1) {
    return Number.NEGATIVE_INFINITY
  }

  if (didSequenceTerminate) {
    const topBucket = calendarBucket(descendingTimestamps[0] / SECOND, currentMomentMs, firstDayOfWeek)
    const belowBucket = calendarBucket(descendingTimestamps[selectedIndex] / SECOND, currentMomentMs, firstDayOfWeek)

    if (topBucket.key === belowBucket.key) {
      return Number.POSITIVE_INFINITY
    }
  }

  return descendingTimestamps[selectedIndex - 1]
}

export function groupEntriesByRecency(
  entries: readonly SidebarSessionEntry[],
  nowMs = Date.now(),
  weekStartsOn = localeWeekStartDay(),
  maxGroups = Number.POSITIVE_INFINITY
): SidebarListRow[] {
  const resultRows: SidebarListRow[] = []
  const recordedKeys = new Set<string>()
  const thresholdMs = determineHeadRunCutoffTimestamp(entries, nowMs, weekStartsOn)
  let activeBucketKey: string | null = null
  let totalGroupsCount = 1

  for (const entry of entries) {
    if (entry.branchStem) {
      resultRows.push({ entry, kind: 'session' })
      continue
    }

    const entryRecencyMs = extractEntryTimestampMs(entry)

    if (entryRecencyMs >= thresholdMs) {
      resultRows.push({ entry, kind: 'session' })
      activeBucketKey = '__recent__'
      continue
    }

    const calculatedBucket = calendarBucket(entryRecencyMs / SECOND, nowMs, weekStartsOn)

    if (calculatedBucket.key !== activeBucketKey) {
      activeBucketKey = calculatedBucket.key
      const hasEmittedKey = recordedKeys.has(calculatedBucket.key)
      recordedKeys.add(calculatedBucket.key)

      if (resultRows.length > 0 && !hasEmittedKey) {
        if (totalGroupsCount >= maxGroups) {
          break
        }
        totalGroupsCount += 1
        resultRows.push({ bucket: calculatedBucket, key: calculatedBucket.key, kind: 'divider' })
      }
    }

    resultRows.push({ entry, kind: 'session' })
  }

  return resultRows
}

export function groupEntriesByStatus(
  entries: readonly SidebarSessionEntry[],
  isWorking: (entry: SidebarSessionEntry) => boolean,
  labels: { done: string; working: string }
): SidebarListRow[] {
  const workingEntries: SidebarSessionEntry[] = []
  const completedEntries: SidebarSessionEntry[] = []
  let activeBin = completedEntries

  for (const entry of entries) {
    if (!entry.branchStem) {
      activeBin = isWorking(entry) ? workingEntries : completedEntries
    }
    activeBin.push(entry)
  }

  const generatedRows: SidebarListRow[] = []

  if (workingEntries.length > 0) {
    generatedRows.push({ key: 'status:working', kind: 'divider', label: labels.working })
    generatedRows.push(...toSessionRows(workingEntries))
  }

  if (completedEntries.length > 0) {
    generatedRows.push({ key: 'status:done', kind: 'divider', label: labels.done })
    generatedRows.push(...toSessionRows(completedEntries))
  }

  return generatedRows
}

export function toSessionRows(entries: readonly SidebarSessionEntry[]): SidebarListRow[] {
  return entries.map(entry => ({ entry, kind: 'session' }))
}

export function hideCollapsedGroupRows(
  rows: readonly SidebarListRow[],
  isOpen: (key: string) => boolean
): SidebarListRow[] {
  const filteredRows: SidebarListRow[] = []
  let isSectionCollapsed = false

  for (const row of rows) {
    if (row.kind === 'divider') {
      isSectionCollapsed = !isOpen(row.key)
      filteredRows.push(row)
      continue
    }

    if (!isSectionCollapsed) {
      filteredRows.push(row)
    }
  }

  return filteredRows.length === rows.length ? (rows as SidebarListRow[]) : filteredRows
}
