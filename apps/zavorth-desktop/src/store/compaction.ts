import { atom, computed } from 'nanostores'

const resolveSessionKey = (sessionId: string | null | undefined): string => sessionId ?? ''

export const $compactingSessions = atom<Record<string, true>>({})

export function sessionCompacting(sessionId: null | string) {
  return computed($compactingSessions, sessions => resolveSessionKey(sessionId) in sessions)
}

export function setSessionCompacting(sessionId: string | null | undefined, isActive: boolean): void {
  const sessionKey = resolveSessionKey(sessionId)
  const currentMap = $compactingSessions.get()

  if (isActive) {
    if (sessionKey in currentMap) {
      return
    }
    $compactingSessions.set({ ...currentMap, [sessionKey]: true })
    return
  }

  if (!(sessionKey in currentMap)) {
    return
  }

  const updatedMap = { ...currentMap }
  delete updatedMap[sessionKey]
  $compactingSessions.set(updatedMap)
}

export function reconcileSessionCompacting(
  sessionId: string | null | undefined,
  _evidence: 'resumed' | 'terminal'
): void {
  setSessionCompacting(sessionId, false)
}
