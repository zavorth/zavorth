import { atom, computed } from 'nanostores'

const getSessionLookupKey = (sessionId: string | null | undefined): string => sessionId ?? ''

export const $providerWaitSessions = atom<Record<string, string>>({})

export function sessionProviderWait(sessionId: null | string) {
  return computed($providerWaitSessions, sessions => sessions[getSessionLookupKey(sessionId)] ?? '')
}

export function setSessionProviderWait(sessionId: string | null | undefined, text: string): void {
  const sessionKey = getSessionLookupKey(sessionId)
  const currentSessions = $providerWaitSessions.get()
  const sanitizedText = text.trim()

  if (!sanitizedText) {
    if (!(sessionKey in currentSessions)) {
      return
    }
    const updated = { ...currentSessions }
    delete updated[sessionKey]
    $providerWaitSessions.set(updated)
    return
  }

  if (currentSessions[sessionKey] === sanitizedText) {
    return
  }

  $providerWaitSessions.set({ ...currentSessions, [sessionKey]: sanitizedText })
}

export function clearSessionProviderWait(sessionId: string | null | undefined): void {
  setSessionProviderWait(sessionId, '')
}

export function clearAllProviderWaits(): void {
  $providerWaitSessions.set({})
}

export function providerWaitText(candidateText: string): string {
  const content = candidateText.trim()
  return /^(?:⏳|⚠|↻|⚙)\s*(?:waiting on|loading|processing prompt|no (?:output|response)|model returned)/i.test(content)
    ? content
    : ''
}

export function parseModelLoadWait(
  text: string
): null | { kind: 'load' | 'prefill'; model: string; percent: null | number } {
  const content = text.trim()

  const loadPattern = /^⏳\s*loading\s+(.+?)\s+into memory\s+—\s+(\d{1,3})%/i.exec(content)
  if (loadPattern) {
    return {
      kind: 'load',
      model: loadPattern[1],
      percent: Math.max(0, Math.min(100, Number(loadPattern[2])))
    }
  }

  const prefillPattern = /^⚙\s*processing prompt(?:\s+—\s+(\d{1,3})%)?/i.exec(content)
  if (prefillPattern) {
    return {
      kind: 'prefill',
      model: '',
      percent: prefillPattern[1] === undefined ? null : Math.max(0, Math.min(100, Number(prefillPattern[1])))
    }
  }

  return null
}
