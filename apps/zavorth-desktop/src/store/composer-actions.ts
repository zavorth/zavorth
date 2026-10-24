import { atom } from 'nanostores'

export interface ComposerAction {
  id: string
  label: string
  icon?: string
  disabled?: boolean
  run: (sessionId: string) => Promise<void> | void
}

export const $composerActionsBySession = atom<Record<string, ComposerAction[]>>({})

function areActionSetsFunctionallyEquivalent(
  first: readonly ComposerAction[],
  second: readonly ComposerAction[]
): boolean {
  if (first.length !== second.length) {
    return false
  }

  return first.every((actionItem, index) => {
    const counterpart = second[index]!
    return (
      actionItem.id === counterpart.id &&
      actionItem.label === counterpart.label &&
      actionItem.icon === counterpart.icon &&
      actionItem.disabled === counterpart.disabled
    )
  })
}

export function setComposerActions(sessionId: string, newActions: ComposerAction[]): void {
  const currentActionMap = $composerActionsBySession.get()

  if (
    !sessionId ||
    (currentActionMap[sessionId]
      ? areActionSetsFunctionallyEquivalent(currentActionMap[sessionId], newActions)
      : newActions.length === 0)
  ) {
    return
  }

  const updatedActionMap = { ...currentActionMap }

  if (newActions.length > 0) {
    updatedActionMap[sessionId] = newActions
  } else {
    delete updatedActionMap[sessionId]
  }

  $composerActionsBySession.set(updatedActionMap)
}
