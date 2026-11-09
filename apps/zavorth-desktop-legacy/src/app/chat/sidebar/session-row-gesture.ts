export type SessionRowClickAction = 'archive' | 'newTab' | 'newWindow' | 'pin' | 'resume'

export interface SessionRowClickModifiers {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

export function resolveSessionRowClick(
  { altKey, ctrlKey, metaKey, shiftKey }: SessionRowClickModifiers,
  opts: { canOpenWindow: boolean }
): SessionRowClickAction {
  const isPrimaryModifierPressed = metaKey || ctrlKey

  if (altKey && shiftKey) {
    return 'archive'
  }

  if (isPrimaryModifierPressed && shiftKey && opts.canOpenWindow) {
    return 'newWindow'
  }

  if (isPrimaryModifierPressed) {
    return 'newTab'
  }

  if (shiftKey) {
    return 'pin'
  }

  return 'resume'
}
