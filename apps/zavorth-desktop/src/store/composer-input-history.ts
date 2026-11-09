import { atom, type WritableAtom } from 'nanostores'

export interface SessionBrowseState {
  cursor: number
  draftSnapshot: string
}

export class ComposerInputHistoryCoordinator {
  private readonly browseStore: WritableAtom<Record<string, SessionBrowseState>>

  constructor(browseStore: WritableAtom<Record<string, SessionBrowseState>>) {
    this.browseStore = browseStore
  }

  private isValidSessionId(sessionId: string | null | undefined): sessionId is string {
    return typeof sessionId === 'string' && sessionId.trim().length > 0
  }

  private acquireSessionState(sessionId: string): SessionBrowseState {
    const storeSnapshot = { ...this.browseStore.get() }
    let state = storeSnapshot[sessionId]

    if (!state) {
      state = { cursor: -1, draftSnapshot: '' }
      storeSnapshot[sessionId] = state
      this.browseStore.set(storeSnapshot)
    }

    return state
  }

  private commitStateChanges(): void {
    this.browseStore.set({ ...this.browseStore.get() })
  }

  public stepBackward(
    sessionId: string | null | undefined,
    draftBuffer: string,
    historyEntries: readonly string[]
  ): string | null {
    if (!this.isValidSessionId(sessionId) || historyEntries.length === 0) {
      return null
    }

    const state = this.acquireSessionState(sessionId)

    if (state.cursor === -1) {
      state.draftSnapshot = draftBuffer
      state.cursor = 0
    } else if (state.cursor < historyEntries.length - 1) {
      state.cursor += 1
    } else {
      return null
    }

    this.commitStateChanges()
    return historyEntries[state.cursor]!
  }

  public stepForward(
    sessionId: string | null | undefined,
    historyEntries: readonly string[]
  ): { text: string; returnedToPresent: boolean } | null {
    if (!this.isValidSessionId(sessionId)) {
      return null
    }

    const state = this.acquireSessionState(sessionId)

    if (state.cursor === -1) {
      return null
    }

    if (state.cursor > 0) {
      state.cursor -= 1
      this.commitStateChanges()
      return { text: historyEntries[state.cursor]!, returnedToPresent: false }
    }

    const restoredDraft = state.draftSnapshot
    state.cursor = -1
    state.draftSnapshot = ''
    this.commitStateChanges()

    return { text: restoredDraft, returnedToPresent: true }
  }

  public reset(sessionId: string | null | undefined): void {
    if (!this.isValidSessionId(sessionId)) {
      return
    }

    const storeSnapshot = { ...this.browseStore.get() }
    if (!storeSnapshot[sessionId]) {
      return
    }

    storeSnapshot[sessionId] = { cursor: -1, draftSnapshot: '' }
    this.browseStore.set(storeSnapshot)
  }

  public isNavigating(sessionId: string | null | undefined): boolean {
    if (!this.isValidSessionId(sessionId)) {
      return false
    }
    const state = this.browseStore.get()[sessionId]
    return state ? state.cursor >= 0 : false
  }

  public static extractUserHistoryEntries<T extends { role: string }>(
    messages: readonly T[],
    extractText: (msg: T) => string
  ): string[] {
    const historicalPrompts: string[] = []

    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index]!
      if (message.role !== 'user') {
        continue
      }

      const content = extractText(message).trim()
      if (content.length > 0) {
        historicalPrompts.push(content)
      }
    }

    return historicalPrompts
  }
}

export const $perSessionBrowse = atom<Record<string, SessionBrowseState>>({})

const defaultHistoryCoordinator = new ComposerInputHistoryCoordinator($perSessionBrowse)

export function deriveUserHistory<T extends { role: string }>(
  messages: readonly T[],
  getText: (m: T) => string
): string[] {
  return ComposerInputHistoryCoordinator.extractUserHistoryEntries(messages, getText)
}

export function browseBackward(
  sessionId: string | null | undefined,
  currentDraft: string,
  history: readonly string[]
): string | null {
  return defaultHistoryCoordinator.stepBackward(sessionId, currentDraft, history)
}

export function browseForward(
  sessionId: string | null | undefined,
  history: readonly string[]
): { text: string; returnedToPresent: boolean } | null {
  return defaultHistoryCoordinator.stepForward(sessionId, history)
}

export function resetBrowseState(sessionId: string | null | undefined): void {
  defaultHistoryCoordinator.reset(sessionId)
}

export function isBrowsingHistory(sessionId: string | null | undefined): boolean {
  return defaultHistoryCoordinator.isNavigating(sessionId)
}
