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

export class RuntimeDisconnectionRecoveryCoordinator {
  public static readonly MAXIMUM_PERMITTED_CONSECUTIVE_HEALS = 3
  private static readonly healedRuntimesRegistry = new Set<string>()

  public static resolveStoredSessionIdentity(runtimeIdentifier: string): string | null {
    const cachedState = $sessionStates.get()[runtimeIdentifier]?.storedSessionId
    if (cachedState) {
      return cachedState
    }

    const matchedTile = $sessionTiles.get().find(tile => tile.runtimeId === runtimeIdentifier)
    return matchedTile?.storedSessionId ?? null
  }

  public static acknowledgeLiveness(runtimeIdentifier: string): void {
    if (healsByStoredId.size === 0) {
      return
    }

    const storedIdentity = this.resolveStoredSessionIdentity(runtimeIdentifier)
    if (storedIdentity) {
      healsByStoredId.delete(storedIdentity)
    }
  }

  public static triggerRuntimeRecovery(runtimeIdentifier: string): boolean {
    if (!runtimeIdentifier || this.healedRuntimesRegistry.has(runtimeIdentifier)) {
      return false
    }

    this.healedRuntimesRegistry.add(runtimeIdentifier)

    const storedIdentity = this.resolveStoredSessionIdentity(runtimeIdentifier)
    if (!storedIdentity) {
      return false
    }

    const currentHealCount = healsByStoredId.get(storedIdentity) ?? 0
    if (currentHealCount >= this.MAXIMUM_PERMITTED_CONSECUTIVE_HEALS) {
      return false
    }

    healsByStoredId.set(storedIdentity, currentHealCount + 1)

    unbindTileRuntime(runtimeIdentifier)

    if ($activeSessionId.get() === runtimeIdentifier) {
      requestSessionResume(storedIdentity)
    }

    return true
  }

  public static resetStateForTests(): void {
    this.healedRuntimesRegistry.clear()
    healsByStoredId.clear()
  }
}

export function markSessionGone(sid: string): void {
  if (!sid) {
    return
  }

  latchSessionGone(sid)
  markRuntimeGone(sid)
}

export function noteRuntimeAlive(runtimeId: string): void {
  RuntimeDisconnectionRecoveryCoordinator.acknowledgeLiveness(runtimeId)
}

export function markRuntimeGone(runtimeId: string): boolean {
  return RuntimeDisconnectionRecoveryCoordinator.triggerRuntimeRecovery(runtimeId)
}

export function resetRuntimeGoneHealing(): void {
  RuntimeDisconnectionRecoveryCoordinator.resetStateForTests()
}
