import { Codecs, persistentAtom } from '@/lib/persisted'
import { stableArray } from '@/lib/stable-array'
import { readKey } from '@/lib/storage'
import { $activeGatewayProfile, normalizeProfileKey } from '@/store/profile'
import type { SessionInfo } from '@/types/zavorth'

import {
  $cronSessions,
  $messagingSessions,
  $selectedStoredSessionId,
  $sessions,
  $unreadFinishedSessionIds,
  sessionMatchesStoredId,
  sessionPinId
} from './session'
import { isBrowserWindow, isSecondaryWindow } from './windows'

export type SeenCounts = Record<string, Record<string, number>>
export type Markers = Record<string, string[]>

const isPlainDictionary = (val: unknown): val is Record<string, unknown> =>
  Boolean(val) && typeof val === 'object' && !Array.isArray(val)

export function sanitizeSeenCounts(payload: unknown): SeenCounts {
  if (!isPlainDictionary(payload)) {
    return {}
  }

  const sanitized: SeenCounts = {}

  for (const [profileName, profileBucket] of Object.entries(payload)) {
    if (!isPlainDictionary(profileBucket)) {
      continue
    }

    const filtered = Object.fromEntries(
      Object.entries(profileBucket).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])
      )
    )

    if (Object.keys(filtered).length > 0) {
      sanitized[profileName] = filtered
    }
  }

  return sanitized
}

export function sanitizeMarkers(payload: unknown): Markers {
  if (!isPlainDictionary(payload)) {
    return {}
  }

  const sanitized: Markers = {}

  for (const [profileName, markerList] of Object.entries(payload)) {
    if (!Array.isArray(markerList)) {
      continue
    }

    const validIds = markerList.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    if (validIds.length > 0) {
      sanitized[profileName] = validIds
    }
  }

  return sanitized
}

export const $sessionSeenCounts = persistentAtom<SeenCounts>(
  'zavorth.orchestration.session_seen_counts',
  {},
  Codecs.json(sanitizeSeenCounts)
)

export const $unreadFinishedMarkers = persistentAtom<Markers>(
  'zavorth.orchestration.unread_finished_sessions',
  {},
  Codecs.json(sanitizeMarkers)
)

export class SessionUnreadWatermarkCoordinator {
  public static readonly MAXIMUM_WATERMARK_ENTRIES = 2000
  public static readonly MAXIMUM_PROFILE_MARKERS = 200

  public static aggregateLoadedRows(): SessionInfo[] {
    return [$sessions.get(), $cronSessions.get(), $messagingSessions.get()].flat()
  }

  public static isTargetRowSelected(row: SessionInfo, activeSelectedId: string | null): boolean {
    return Boolean(activeSelectedId && sessionMatchesStoredId(row, activeSelectedId))
  }

  public static extractProfileKey(row: SessionInfo): string {
    return normalizeProfileKey(row.profile)
  }

  public static findMatchingRow(storedSessionId: string): SessionInfo | undefined {
    const candidates = this.aggregateLoadedRows().filter(candidate =>
      sessionMatchesStoredId(candidate, storedSessionId)
    )

    if (candidates.length <= 1) {
      return candidates[0]
    }

    const activeProfile = normalizeProfileKey($activeGatewayProfile.get())
    return candidates.find(candidate => this.extractProfileKey(candidate) === activeProfile) ?? candidates[0]
  }

  public static resolveProfileScope(hint?: null | string): string {
    return normalizeProfileKey((hint ?? '').trim() || $activeGatewayProfile.get())
  }

  public static determineRowProfile(storedSessionId: string): string {
    const matched = this.findMatchingRow(storedSessionId)
    return matched ? this.extractProfileKey(matched) : this.resolveProfileScope()
  }

  public static commitMarkerBucket(profile: string, targetIds: readonly string[]): void {
    const current = $unreadFinishedMarkers.get()
    const updated = { ...current }

    if (targetIds.length > 0) {
      updated[profile] = [...targetIds]
    } else {
      delete updated[profile]
    }

    $unreadFinishedMarkers.set(updated)
  }

  public static markUnread(storedSessionId: string, profileHint?: null | string): void {
    const transientUnread = $unreadFinishedSessionIds.get()
    if (!transientUnread.includes(storedSessionId)) {
      $unreadFinishedSessionIds.set([...transientUnread, storedSessionId])
    }

    const matchedRow = this.findMatchingRow(storedSessionId)
    const targetProfile = matchedRow ? this.extractProfileKey(matchedRow) : this.resolveProfileScope(profileHint)
    const durableLineageId = matchedRow ? sessionPinId(matchedRow) : storedSessionId

    const profileBucket = $unreadFinishedMarkers.get()[targetProfile] ?? []
    if (profileBucket.includes(durableLineageId)) {
      return
    }

    const concatenated = [...profileBucket, durableLineageId]
    const clamped = concatenated.length > this.MAXIMUM_PROFILE_MARKERS
      ? concatenated.slice(concatenated.length - this.MAXIMUM_PROFILE_MARKERS)
      : concatenated

    this.commitMarkerBucket(targetProfile, clamped)
  }

  public static acknowledgeRow(row: SessionInfo): void {
    const targetProfile = this.extractProfileKey(row)
    const durableLineageId = sessionPinId(row)

    if (Number.isFinite(row.message_count)) {
      const activeSeen = $sessionSeenCounts.get()
      const bucket = activeSeen[targetProfile]

      if (bucket?.[durableLineageId] !== row.message_count) {
        $sessionSeenCounts.set({
          ...activeSeen,
          [targetProfile]: { ...bucket, [durableLineageId]: row.message_count }
        })
      }
    }

    const markerBucket = $unreadFinishedMarkers.get()[targetProfile]
    if (!markerBucket) {
      return
    }

    const remaining = markerBucket.filter(id => id !== durableLineageId && !sessionMatchesStoredId(row, id))
    if (remaining.length !== markerBucket.length) {
      this.commitMarkerBucket(targetProfile, remaining)
    }
  }

  public static acknowledgeStoredId(storedSessionId: string | null, profileHint?: null | string): void {
    if (!storedSessionId) {
      return
    }

    const matchedRow = this.findMatchingRow(storedSessionId)
    if (matchedRow) {
      this.acknowledgeRow(matchedRow)
      return
    }

    const targetProfile = this.resolveProfileScope(profileHint)
    const markerBucket = $unreadFinishedMarkers.get()[targetProfile]
    if (!markerBucket) {
      return
    }

    const remaining = markerBucket.filter(id => id !== storedSessionId)
    if (remaining.length !== markerBucket.length) {
      this.commitMarkerBucket(targetProfile, remaining)
    }
  }

  public static acknowledgeAll(): void {
    for (const row of this.aggregateLoadedRows()) {
      this.acknowledgeRow(row)
    }
  }

  public static forget(
    candidateIds: readonly (null | string | undefined)[],
    profileScope?: null | string
  ): void {
    const filteredIds = new Set(candidateIds.filter((id): id is string => Boolean(id)))
    if (filteredIds.size === 0) {
      return
    }

    const targetKey = normalizeProfileKey(profileScope)
    const currentSeen = $sessionSeenCounts.get()
    const targetBucket = currentSeen[targetKey]

    if (targetBucket) {
      const keptCounts = Object.fromEntries(
        Object.entries(targetBucket).filter(([id]) => !filteredIds.has(id))
      )

      if (Object.keys(keptCounts).length !== Object.keys(targetBucket).length) {
        const nextSeen = { ...currentSeen }
        if (Object.keys(keptCounts).length > 0) {
          nextSeen[targetKey] = keptCounts
        } else {
          delete nextSeen[targetKey]
        }
        $sessionSeenCounts.set(nextSeen)
      }
    }

    const currentMarkers = $unreadFinishedMarkers.get()[targetKey]
    if (currentMarkers) {
      const keptMarkers = currentMarkers.filter(id => !filteredIds.has(id))
      if (keptMarkers.length !== currentMarkers.length) {
        this.commitMarkerBucket(targetKey, keptMarkers)
      }
    }

    const transientList = $unreadFinishedSessionIds.get()
    const filteredTransient = transientList.filter(id => !filteredIds.has(id))
    if (filteredTransient.length !== transientList.length) {
      $unreadFinishedSessionIds.set(filteredTransient)
    }
  }

  public static ingestIncomingRows(rows: readonly SessionInfo[]): void {
    const activeSelectedId = $selectedStoredSessionId.get()
    const activeSelectedProfile = activeSelectedId ? this.determineRowProfile(activeSelectedId) : null
    const currentSeen = $sessionSeenCounts.get()
    let pendingSeenMutation: SeenCounts | null = null

    const recordWatermark = (profile: string, durableId: string, count: number): void => {
      pendingSeenMutation ??= { ...currentSeen }
      pendingSeenMutation[profile] = { ...pendingSeenMutation[profile], [durableId]: count }
    }

    for (const row of rows) {
      if (!Number.isFinite(row.message_count)) {
        continue
      }

      const profile = this.extractProfileKey(row)
      const durableId = sessionPinId(row)
      const bucket = pendingSeenMutation?.[profile] ?? currentSeen[profile]

      if (profile === activeSelectedProfile && this.isTargetRowSelected(row, activeSelectedId)) {
        if (bucket?.[durableId] !== row.message_count) {
          recordWatermark(profile, durableId, row.message_count)
        }

        const activeMarkers = $unreadFinishedMarkers.get()[profile]
        if (activeMarkers) {
          const retained = activeMarkers.filter(id => id !== durableId && !sessionMatchesStoredId(row, id))
          if (retained.length !== activeMarkers.length) {
            this.commitMarkerBucket(profile, retained)
          }
        }
      } else if (!bucket || !(durableId in bucket)) {
        recordWatermark(profile, durableId, row.message_count)
      }
    }

    if (pendingSeenMutation) {
      $sessionSeenCounts.set(this.pruneExcessiveWatermarks(pendingSeenMutation, rows))
    }
  }

  public static pruneExcessiveWatermarks(seen: SeenCounts, rows: readonly SessionInfo[]): SeenCounts {
    const totalEntries = Object.values(seen).reduce((accum, b) => accum + Object.keys(b).length, 0)
    if (totalEntries <= this.MAXIMUM_WATERMARK_ENTRIES) {
      return seen
    }

    const markersSnapshot = $unreadFinishedMarkers.get()
    const retentionDirectory = new Map<string, Set<string>>()

    const getRetentionSet = (profile: string): Set<string> => {
      let bucket = retentionDirectory.get(profile)
      if (!bucket) {
        bucket = new Set(markersSnapshot[profile] ?? [])
        retentionDirectory.set(profile, bucket)
      }
      return bucket
    }

    for (const row of rows) {
      getRetentionSet(this.extractProfileKey(row)).add(sessionPinId(row))
    }

    const pruned: SeenCounts = {}
    for (const [profile, bucket] of Object.entries(seen)) {
      const allowedKeys = getRetentionSet(profile)
      const filteredBucket = Object.fromEntries(
        Object.entries(bucket).filter(([id]) => allowedKeys.has(id))
      )

      if (Object.keys(filteredBucket).length > 0) {
        pruned[profile] = filteredBucket
      }
    }

    return pruned
  }

  public static recalculateTransientUnread(): void {
    const activeSelectedId = $selectedStoredSessionId.get()
    const activeMarkers = $unreadFinishedMarkers.get()
    const activeSeen = $sessionSeenCounts.get()
    const detectedUnread: string[] = []

    const isExplicitlyMarked = (row: SessionInfo, durableId: string): boolean => {
      const bucket = activeMarkers[this.extractProfileKey(row)]
      return Boolean(bucket?.includes(durableId) || bucket?.includes(row.id))
    }

    for (const row of [$sessions.get(), $cronSessions.get()].flat()) {
      if (this.isTargetRowSelected(row, activeSelectedId)) {
        continue
      }

      const durableId = sessionPinId(row)
      const watermark = activeSeen[this.extractProfileKey(row)]?.[durableId]
      const exceedsWatermark =
        typeof watermark === 'number' && Number.isFinite(row.message_count) && row.message_count > watermark

      if (exceedsWatermark || isExplicitlyMarked(row, durableId)) {
        detectedUnread.push(row.id)
      }
    }

    for (const row of $messagingSessions.get()) {
      if (!this.isTargetRowSelected(row, activeSelectedId) && isExplicitlyMarked(row, sessionPinId(row))) {
        detectedUnread.push(row.id)
      }
    }

    const loadedUniverse = this.aggregateLoadedRows()
    for (const existingId of $unreadFinishedSessionIds.get()) {
      if (
        existingId !== activeSelectedId &&
        !detectedUnread.includes(existingId) &&
        !loadedUniverse.some(row => sessionMatchesStoredId(row, existingId))
      ) {
        detectedUnread.push(existingId)
      }
    }

    const currentTransient = $unreadFinishedSessionIds.get()
    const stabilized = stableArray(currentTransient, detectedUnread)

    if (stabilized !== currentTransient) {
      $unreadFinishedSessionIds.set([...stabilized])
    }
  }

  public static rehydratePersistedStateFromStorage(): void {
    try {
      const rawSeen = readKey('zavorth.orchestration.session_seen_counts')
      const diskSeen = rawSeen ? sanitizeSeenCounts(JSON.parse(rawSeen) as unknown) : {}
      const memorySeen = $sessionSeenCounts.get()
      const mergedSeen: SeenCounts = { ...diskSeen }

      for (const [profile, bucket] of Object.entries(memorySeen)) {
        mergedSeen[profile] = { ...mergedSeen[profile], ...bucket }
      }
      $sessionSeenCounts.set(mergedSeen)

      const rawMarkers = readKey('zavorth.orchestration.unread_finished_sessions')
      const diskMarkers = rawMarkers ? sanitizeMarkers(JSON.parse(rawMarkers) as unknown) : {}
      const memoryMarkers = $unreadFinishedMarkers.get()
      const mergedMarkers: Markers = { ...diskMarkers }

      for (const [profile, ids] of Object.entries(memoryMarkers)) {
        mergedMarkers[profile] = Array.from(new Set([...(mergedMarkers[profile] ?? []), ...ids]))
      }
      $unreadFinishedMarkers.set(mergedMarkers)
    } catch {
      // Retain memory state on storage failure
    }
  }
}

export function markSessionUnreadFinished(storedSessionId: string, profileHint?: null | string): void {
  SessionUnreadWatermarkCoordinator.markUnread(storedSessionId, profileHint)
}

export function ackStoredSessionId(storedSessionId: null | string, profileHint?: null | string): void {
  SessionUnreadWatermarkCoordinator.acknowledgeStoredId(storedSessionId, profileHint)
}

export function ackAllSessionsRead(): void {
  SessionUnreadWatermarkCoordinator.acknowledgeAll()
}

export function forgetSessionUnread(
  candidateIds: readonly (null | string | undefined)[],
  profile?: null | string
): void {
  SessionUnreadWatermarkCoordinator.forget(candidateIds, profile)
}

let hasRehydratedStorage = false

function handleSessionListMutation(): void {
  if (!hasRehydratedStorage) {
    hasRehydratedStorage = true
    SessionUnreadWatermarkCoordinator.rehydratePersistedStateFromStorage()
  }

  SessionUnreadWatermarkCoordinator.ingestIncomingRows(SessionUnreadWatermarkCoordinator.aggregateLoadedRows())
  SessionUnreadWatermarkCoordinator.recalculateTransientUnread()
}

if (!isSecondaryWindow() && !isBrowserWindow()) {
  $sessions.listen(handleSessionListMutation)
  $cronSessions.listen(handleSessionListMutation)
  $messagingSessions.listen(handleSessionListMutation)
  $selectedStoredSessionId.listen(id => ackStoredSessionId(id))
}
