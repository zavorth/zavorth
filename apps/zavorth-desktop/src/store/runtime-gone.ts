import { $activeSessionId, requestSessionResume } from './session'
import {
  healsByStoredId,
  isSessionGone,
  isSessionGoneForBackgroundPolling,
  latchSessionGone,
  resetBackgroundPollingGuard,
  resetBackgroundPollingGuardAfterRebind
} from './session-gone-latch'
import { $sessionStates, $sessionTiles, unbindTileRuntime } from './session-states'

export {
  isSessionGone,
  isSessionGoneForBackgroundPolling,
  resetBackgroundPollingGuard,
  resetBackgroundPollingGuardAfterRebind
}

export function markSessionGone(sessionId: string): void {
  if (!sessionId) {
    return
  }

  latchSessionGone(sessionId)
  markRuntimeGone(sessionId)
}

const recoveredRuntimeRegistry = new Set<string>()
const MAX_CONSECUTIVE_HEAL_ATTEMPTS = 3

function resolveStoredIdFromRuntime(runtimeId: string): string | null {
  const cachedState = $sessionStates.get()[runtimeId]?.storedSessionId
  if (cachedState) {
    return cachedState
  }

  const matchingTile = $sessionTiles.get().find(tile => tile.runtimeId === runtimeId)
  return matchingTile?.storedSessionId ?? null
}

export function noteRuntimeAlive(runtimeId: string): void {
  if (healsByStoredId.size === 0) {
    return
  }

  const storedId = resolveStoredIdFromRuntime(runtimeId)
  if (storedId) {
    healsByStoredId.delete(storedId)
  }
}

export function markRuntimeGone(runtimeId: string): boolean {
  if (!runtimeId || recoveredRuntimeRegistry.has(runtimeId)) {
    return false
  }

  recoveredRuntimeRegistry.add(runtimeId)

  const storedId = resolveStoredIdFromRuntime(runtimeId)
  if (!storedId) {
    return false
  }

  const recordedCount = healsByStoredId.get(storedId) ?? 0
  if (recordedCount >= MAX_CONSECUTIVE_HEAL_ATTEMPTS) {
    return false
  }

  healsByStoredId.set(storedId, recordedCount + 1)

  unbindTileRuntime(runtimeId)

  if ($activeSessionId.get() === runtimeId) {
    requestSessionResume(storedId)
  }

  return true
}

export function resetRuntimeGoneHealing(): void {
  recoveredRuntimeRegistry.clear()
  healsByStoredId.clear()
}
