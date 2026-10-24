import { atom, computed } from 'nanostores'

const resolveSessionKey = (sessionId: string | null | undefined): string => sessionId ?? ''

export interface DraftingTool {
  name: string
  since: number
}

export const $draftingToolSessions = atom<Record<string, DraftingTool>>({})

export function sessionDraftingTool(sessionId: null | string) {
  return computed($draftingToolSessions, sessions => sessions[resolveSessionKey(sessionId)] ?? null)
}

export function setSessionDraftingTool(sessionId: string | null | undefined, toolName: string): void {
  const sessionKey = resolveSessionKey(sessionId)
  const currentRecord = $draftingToolSessions.get()

  if (!toolName) {
    if (!(sessionKey in currentRecord)) {
      return
    }

    const updated = { ...currentRecord }
    delete updated[sessionKey]
    $draftingToolSessions.set(updated)
    return
  }

  if (currentRecord[sessionKey]?.name === toolName) {
    return
  }

  $draftingToolSessions.set({
    ...currentRecord,
    [sessionKey]: { name: toolName, since: Date.now() }
  })
}
