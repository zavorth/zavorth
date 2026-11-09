import { type SidebarSessionEntry } from '@/lib/session-branch-tree'
import { calendarBucket, HOUR, localeWeekStartDay, MINUTE, SECOND, type SessionBucket } from '@/lib/time'

export type SidebarListRow =
  | { bucket: SessionBucket; key: string; kind: 'divider' }
  | { entry: SidebarSessionEntry; kind: 'session' }
  | { key: string; kind: 'divider'; label: string }

const extractRecencyTimestampMs = (item: SidebarSessionEntry): number => {
  const timestampSec = item.session.last_active || item.session.started_at || 0
  return timestampSec * SECOND
}

const DESIRED_HEAD_ITEMS = 5
const MINIMUM_PAUSE_GAP_MS = 30 * MINUTE
const MAXIMUM_BURST_GAP_MS = 8 * HOUR

function computeHeadCutoffThresholdMs(
  entries: readonly SidebarSessionEntry[],
  currentEpochMs: number,
  firstDayOfWeek: number
): number {
  const descendingTimestamps = entries
    .filter(entry => !entry.branchStem)
    .map(extractRecencyTimestampMs)
    .sort((left, right) => right - left)

  if (descendingTimestamps.length <= 1) {
    return Number.NEGATIVE_INFINITY
  }

  let selectedIndex = -1
  let optimalDistance = Number.POSITIVE_INFINITY
  let burstTerminated = false

  for (let idx = 1; idx < descendingTimestamps.length; idx++) {
    const elapsedGap = descendingTimestamps[idx - 1] - descendingTimestamps[idx]
    const gapExceedsBurst = elapsedGap > MAXIMUM_BURST_GAP_MS

    if (elapsedGap >= MINIMUM_PAUSE_GAP_MS || gapExceedsBurst) {
      const candidateDistance = Math.abs(Math.log(idx / DESIRED_HEAD_ITEMS))
      if (candidateDistance < optimalDistance) {
        optimalDistance = candidateDistance
        selectedIndex = idx
        burstTerminated = gapExceedsBurst
      }
    }

    if (gapExceedsBurst) {
      break
    }
  }

  if (selectedIndex === -1) {
    return Number.NEGATIVE_INFINITY
  }

  if (burstTerminated) {
    const initialBucket = calendarBucket(descendingTimestamps[0] / SECOND, currentEpochMs, firstDayOfWeek)
    const splitBucket = calendarBucket(descendingTimestamps[selectedIndex] / SECOND, currentEpochMs, firstDayOfWeek)

    if (initialBucket.key === splitBucket.key) {
      return Number.POSITIVE_INFINITY
    }
  }

  return descendingTimestamps[selectedIndex - 1]
}

export function groupEntriesByRecency(
  entries: readonly SidebarSessionEntry[],
  currentEpochMs = Date.now(),
  firstDayOfWeek = localeWeekStartDay(),
  maxGroups = Number.POSITIVE_INFINITY
): SidebarListRow[] {
  const compiledRows: SidebarListRow[] = []
  const recordedKeys = new Set<string>()
  const headCutoffMs = computeHeadCutoffThresholdMs(entries, currentEpochMs, firstDayOfWeek)
  let activeBucketKey: string | null = null
  let totalGroupsCount = 1

  for (const entry of entries) {
    if (entry.branchStem) {
      compiledRows.push({ entry, kind: 'session' })
      continue
    }

    const itemTimestampMs = extractRecencyTimestampMs(entry)
    if (itemTimestampMs >= headCutoffMs) {
      compiledRows.push({ entry, kind: 'session' })
      activeBucketKey = '__recent__'
      continue
    }

    const bucketInfo = calendarBucket(itemTimestampMs / SECOND, currentEpochMs, firstDayOfWeek)
    if (bucketInfo.key !== activeBucketKey) {
      activeBucketKey = bucketInfo.key
      const alreadyRegistered = recordedKeys.has(bucketInfo.key)
      recordedKeys.add(bucketInfo.key)

      if (compiledRows.length > 0 && !alreadyRegistered) {
        if (totalGroupsCount >= maxGroups) {
          break
        }
        totalGroupsCount++
        compiledRows.push({ bucket: bucketInfo, key: bucketInfo.key, kind: 'divider' })
      }
    }

    compiledRows.push({ entry, kind: 'session' })
  }

  return compiledRows
}

export function groupEntriesByStatus(
  entries: readonly SidebarSessionEntry[],
  isItemActive: (entry: SidebarSessionEntry) => boolean,
  labels: { done: string; working: string }
): SidebarListRow[] {
  const activeCluster: SidebarSessionEntry[] = []
  const completedCluster: SidebarSessionEntry[] = []
  let currentTarget = completedCluster

  for (const entry of entries) {
    if (!entry.branchStem) {
      currentTarget = isItemActive(entry) ? activeCluster : completedCluster
    }
    currentTarget.push(entry)
  }

  return [
    ...(activeCluster.length > 0
      ? [{ key: 'status:working', kind: 'divider' as const, label: labels.working }]
      : []),
    ...toSessionRows(activeCluster),
    ...(completedCluster.length > 0
      ? [{ key: 'status:done', kind: 'divider' as const, label: labels.done }]
      : []),
    ...toSessionRows(completedCluster)
  ]
}

export function toSessionRows(entries: readonly SidebarSessionEntry[]): SidebarListRow[] {
  return entries.map(entry => ({ entry, kind: 'session' }))
}

export function hideCollapsedGroupRows(
  rows: readonly SidebarListRow[],
  isSectionExpanded: (key: string) => boolean
): SidebarListRow[] {
  const visibleRows: SidebarListRow[] = []
  let isSuppressing = false

  for (const row of rows) {
    if (row.kind === 'divider') {
      isSuppressing = !isSectionExpanded(row.key)
      visibleRows.push(row)
      continue
    }

    if (!isSuppressing) {
      visibleRows.push(row)
    }
  }

  return visibleRows.length === rows.length ? (rows as SidebarListRow[]) : visibleRows
}
