import { atom, computed, type ReadableAtom, type WritableAtom } from 'nanostores'

export interface DraftingTool {
  readonly name: string
  readonly since: number
}

export class ToolDraftingLifecycleCoordinator {
  private readonly sessionsStore: WritableAtom<Record<string, DraftingTool>>

  constructor(sessionsStore: WritableAtom<Record<string, DraftingTool>>) {
    this.sessionsStore = sessionsStore
  }

  public static normalizeKey(sessionId: string | null | undefined): string {
    return sessionId ?? ''
  }

  public createSessionDraftingAtom(sessionId: string | null): ReadableAtom<DraftingTool | null> {
    const key = ToolDraftingLifecycleCoordinator.normalizeKey(sessionId)
    return computed(this.sessionsStore, sessions => sessions[key] ?? null)
  }

  public registerDraftingTool(sessionId: string | null | undefined, toolName: string): void {
    const sessionKey = ToolDraftingLifecycleCoordinator.normalizeKey(sessionId)
    const currentSessions = this.sessionsStore.get()

    if (!toolName) {
      if (!(sessionKey in currentSessions)) {
        return
      }

      const updated = { ...currentSessions }
      delete updated[sessionKey]
      this.sessionsStore.set(updated)
      return
    }

    if (currentSessions[sessionKey]?.name === toolName) {
      return
    }

    this.sessionsStore.set({
      ...currentSessions,
      [sessionKey]: {
        name: toolName,
        since: Date.now()
      }
    })
  }
}

export const $draftingToolSessions = atom<Record<string, DraftingTool>>({})

const defaultDraftingCoordinator = new ToolDraftingLifecycleCoordinator($draftingToolSessions)

export function sessionDraftingTool(sessionId: null | string): ReadableAtom<DraftingTool | null> {
  return defaultDraftingCoordinator.createSessionDraftingAtom(sessionId)
}

export function setSessionDraftingTool(sessionId: string | null | undefined, name: string): void {
  defaultDraftingCoordinator.registerDraftingTool(sessionId, name)
}
