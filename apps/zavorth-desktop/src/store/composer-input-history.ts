import { atom } from 'nanostores'

export interface SessionBrowseState {
  cursor: number
  draftSnapshot: string
}

const $perSessionBrowse = atom<Record<string, SessionBrowseState>>({})

function getOrCreateSessionState(sessionId: string): SessionBrowseState {
  const currentRecords = { ...$perSessionBrowse.get() }
  let state = currentRecords[sessionId]

  if (!state) {
    state = { cursor: -1, draftSnapshot: '' }
    currentRecords[sessionId] = state
    $perSessionBrowse.set(currentRecords)
  }

  return state
}

function commitBrowseState(): void {
  $perSessionBrowse.set({ ...$perSessionBrowse.get() })
}

function isSessionStringValid(sessionId: string | null | undefined): sessionId is string {
  return typeof sessionId === 'string' && sessionId.length > 0
}

export function deriveUserHistory<TMessage extends { role: string }>(
  messages: readonly TMessage[],
  extractText: (msg: TMessage) => string
): string[] {
  const historyEntries: string[] = []

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!

    if (message.role !== 'user') {
      continue
    }

    const trimmedText = extractText(message).trim()
    if (trimmedText) {
      historyEntries.push(trimmedText)
    }
  }

  return historyEntries
}

export function browseBackward(
  sessionId: string | null | undefined,
  currentDraft: string,
  history: readonly string[]
): string | null {
  if (!isSessionStringValid(sessionId) || history.length === 0) {
    return null
  }

  const sessionState = getOrCreateSessionState(sessionId)

  if (sessionState.cursor === -1) {
    sessionState.draftSnapshot = currentDraft
    sessionState.cursor = 0
  } else if (sessionState.cursor < history.length - 1) {
    sessionState.cursor += 1
  } else {
    return null
  }

  commitBrowseState()
  return history[sessionState.cursor]!
}

export function browseForward(
  sessionId: string | null | undefined,
  history: readonly string[]
): { text: string; returnedToPresent: boolean } | null {
  if (!isSessionStringValid(sessionId)) {
    return null
  }

  const sessionState = getOrCreateSessionState(sessionId)

  if (sessionState.cursor === -1) {
    return null
  }

  if (sessionState.cursor > 0) {
    sessionState.cursor -= 1
    commitBrowseState()
    return { text: history[sessionState.cursor]!, returnedToPresent: false }
  }

  const draftToRestore = sessionState.draftSnapshot
  sessionState.cursor = -1
  sessionState.draftSnapshot = ''
  commitBrowseState()

  return { text: draftToRestore, returnedToPresent: true }
}

export function resetBrowseState(sessionId: string | null | undefined): void {
  if (!isSessionStringValid(sessionId)) {
    return
  }

  const existingMap = { ...$perSessionBrowse.get() }
  if (!existingMap[sessionId]) {
    return
  }

  existingMap[sessionId] = { cursor: -1, draftSnapshot: '' }
  $perSessionBrowse.set(existingMap)
}

export function isBrowsingHistory(sessionId: string | null | undefined): boolean {
  if (!isSessionStringValid(sessionId)) {
    return false
  }

  const state = $perSessionBrowse.get()[sessionId]
  return state ? state.cursor >= 0 : false
}

export { $perSessionBrowse }
