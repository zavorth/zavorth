import { atom } from 'nanostores'

export const $removedSessionIds = atom<Set<string>>(new Set())

export function tombstoneSessions(idsList: Array<null | string | undefined>): void {
  const nextSet = new Set($removedSessionIds.get())
  const initialSize = nextSet.size

  for (const candidateId of idsList) {
    const sanitized = candidateId?.trim()
    if (sanitized) {
      nextSet.add(sanitized)
    }
  }

  if (nextSet.size !== initialSize) {
    $removedSessionIds.set(nextSet)
  }
}

export function untombstoneSessions(idsList: Array<null | string | undefined>): void {
  const currentSet = $removedSessionIds.get()

  if (currentSet.size === 0) {
    return
  }

  const nextSet = new Set(currentSet)

  for (const candidateId of idsList) {
    const sanitized = candidateId?.trim()
    if (sanitized) {
      nextSet.delete(sanitized)
    }
  }

  if (nextSet.size !== currentSet.size) {
    $removedSessionIds.set(nextSet)
  }
}

export const $sessionMutationsInFlight = atom<Set<string>>(new Set())

function adjustInFlightMutations(idsList: Array<null | string | undefined>, shouldAdd: boolean): void {
  const currentSet = $sessionMutationsInFlight.get()
  const nextSet = new Set(currentSet)

  for (const candidateId of idsList) {
    const sanitized = candidateId?.trim()
    if (sanitized) {
      if (shouldAdd) {
        nextSet.add(sanitized)
      } else {
        nextSet.delete(sanitized)
      }
    }
  }

  if (nextSet.size !== currentSet.size) {
    $sessionMutationsInFlight.set(nextSet)
  }
}

export const beginSessionMutation = (idsList: Array<null | string | undefined>): void =>
  adjustInFlightMutations(idsList, true)

export const endSessionMutation = (idsList: Array<null | string | undefined>): void =>
  adjustInFlightMutations(idsList, false)

export function isSessionRemovalPending(candidateSessionId: null | string | undefined): boolean {
  const sanitizedId = candidateSessionId?.trim()

  if (!sanitizedId) {
    return false
  }

  return $removedSessionIds.get().has(sanitizedId) || $sessionMutationsInFlight.get().has(sanitizedId)
}
