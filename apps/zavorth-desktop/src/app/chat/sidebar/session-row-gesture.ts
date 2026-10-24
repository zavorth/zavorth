export type SessionRowClickAction = 'archive' | 'newTab' | 'newWindow' | 'pin' | 'resume'

export interface SessionRowClickModifiers {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

export function resolveSessionRowClick(
  { altKey, ctrlKey, metaKey, shiftKey }: SessionRowClickModifiers,
  options: { canOpenWindow: boolean }
): SessionRowClickAction {
  const isPrimaryModPressed = metaKey || ctrlKey

  if (altKey && shiftKey) {
    return 'archive'
  }

  if (isPrimaryModPressed && shiftKey && options.canOpenWindow) {
    return 'newWindow'
  }

  if (isPrimaryModPressed) {
    return 'newTab'
  }

  if (shiftKey) {
    return 'pin'
  }

  return 'resume'
}
