export type TerminalClipboardIntent = 'copy' | 'paste' | null

export interface TerminalClipboardContext {
  hasSelection: boolean
  isMac: boolean
}

export function terminalClipboardIntent(
  event: KeyboardEvent,
  context: TerminalClipboardContext
): TerminalClipboardIntent {
  const { hasSelection, isMac } = context

  if (event.type !== 'keydown' || event.altKey) {
    return null
  }

  const keyName = event.key.toLowerCase()

  if (isMac) {
    if (!event.metaKey || event.ctrlKey || event.shiftKey) {
      return null
    }

    if (keyName === 'c') {
      return hasSelection ? 'copy' : null
    }
    if (keyName === 'v') {
      return 'paste'
    }
    return null
  }

  if (!event.ctrlKey || event.metaKey) {
    return null
  }

  if (event.shiftKey) {
    if (keyName === 'c') {
      return hasSelection ? 'copy' : null
    }
    if (keyName === 'v') {
      return 'paste'
    }
    return null
  }

  return keyName === 'c' && hasSelection ? 'copy' : null
}

export function mirrorSelection(host: HTMLElement, text: string): void {
  const helperTextarea = host.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea')
  if (!helperTextarea) {
    return
  }

  if (!text) {
    helperTextarea.value = ''
    return
  }

  helperTextarea.value = text

  if (!host.contains(document.activeElement)) {
    return
  }

  const activeWindowSelection = window.getSelection()
  const isForeignSelectionActive =
    activeWindowSelection &&
    !activeWindowSelection.isCollapsed &&
    activeWindowSelection.anchorNode !== null &&
    !host.contains(activeWindowSelection.anchorNode)

  if (isForeignSelectionActive) {
    return
  }

  helperTextarea.select()
}
