export type TerminalClipboardIntent = 'copy' | 'paste' | null

export function terminalClipboardIntent(
  keyboardEvent: KeyboardEvent,
  { hasSelection, isMac }: { hasSelection: boolean; isMac: boolean }
): TerminalClipboardIntent {
  if (keyboardEvent.type !== 'keydown' || keyboardEvent.altKey) {
    return null
  }

  const normalizedKey = keyboardEvent.key.toLowerCase()

  if (isMac) {
    if (!keyboardEvent.metaKey || keyboardEvent.ctrlKey || keyboardEvent.shiftKey) {
      return null
    }

    return normalizedKey === 'c'
      ? (hasSelection ? 'copy' : null)
      : normalizedKey === 'v'
        ? 'paste'
        : null
  }

  if (!keyboardEvent.ctrlKey || keyboardEvent.metaKey) {
    return null
  }

  if (keyboardEvent.shiftKey) {
    return normalizedKey === 'c'
      ? (hasSelection ? 'copy' : null)
      : normalizedKey === 'v'
        ? 'paste'
        : null
  }

  return normalizedKey === 'c' && hasSelection ? 'copy' : null
}

export function mirrorSelection(hostElement: HTMLElement, selectedText: string): void {
  const hiddenTextarea = hostElement.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea')

  if (!hiddenTextarea) {
    return
  }

  if (!selectedText) {
    hiddenTextarea.value = ''
    return
  }

  hiddenTextarea.value = selectedText

  if (!hostElement.contains(document.activeElement)) {
    return
  }

  const activeWindowSelection = window.getSelection()
  const hasExternalSelection =
    activeWindowSelection &&
    !activeWindowSelection.isCollapsed &&
    activeWindowSelection.anchorNode != null &&
    !hostElement.contains(activeWindowSelection.anchorNode)

  if (hasExternalSelection) {
    return
  }

  hiddenTextarea.select()
}
