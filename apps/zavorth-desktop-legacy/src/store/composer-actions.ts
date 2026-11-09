import { atom, type WritableAtom } from 'nanostores'

export interface ComposerAction {
  readonly id: string
  readonly label: string
  readonly icon?: string
  readonly disabled?: boolean
  readonly run: (sessionId: string) => Promise<void> | void
}

export class ComposerActionRegistry {
  private readonly storeAtom: WritableAtom<Record<string, ComposerAction[]>>

  constructor(storeAtom: WritableAtom<Record<string, ComposerAction[]>>) {
    this.storeAtom = storeAtom
  }

  public static areActionsEquivalent(
    previous: readonly ComposerAction[] | undefined,
    incoming: readonly ComposerAction[]
  ): boolean {
    if (!previous) {
      return incoming.length === 0
    }
    if (previous.length !== incoming.length) {
      return false
    }

    return previous.every((prevAction, index) => {
      const nextAction = incoming[index]!
      return (
        prevAction.id === nextAction.id &&
        prevAction.label === nextAction.label &&
        prevAction.icon === nextAction.icon &&
        prevAction.disabled === nextAction.disabled
      )
    })
  }

  public updateSessionActions(sessionId: string, newActions: ComposerAction[]): void {
    if (!sessionId) {
      return
    }

    const currentMap = this.storeAtom.get()
    const existingActions = currentMap[sessionId]

    if (ComposerActionRegistry.areActionsEquivalent(existingActions, newActions)) {
      return
    }

    const updatedMap = { ...currentMap }
    if (newActions.length > 0) {
      updatedMap[sessionId] = newActions
    } else {
      delete updatedMap[sessionId]
    }

    this.storeAtom.set(updatedMap)
  }
}

export const $composerActionsBySession = atom<Record<string, ComposerAction[]>>({})

const defaultRegistry = new ComposerActionRegistry($composerActionsBySession)

export function setComposerActions(sid: string, actions: ComposerAction[]): void {
  defaultRegistry.updateSessionActions(sid, actions)
}
