export interface TerminalMenuHandle {
  getSelection: () => string
  paste: ((text: string) => void) | null
  selectAll: () => void
}

const terminalMenuHandleRegistry = new WeakMap<Element, TerminalMenuHandle>()

export function registerTerminalContextMenu(
  hostElement: Element,
  menuHandle: TerminalMenuHandle
): () => void {
  terminalMenuHandleRegistry.set(hostElement, menuHandle)

  return () => {
    if (terminalMenuHandleRegistry.get(hostElement) === menuHandle) {
      terminalMenuHandleRegistry.delete(hostElement)
    }
  }
}

export function terminalMenuHandleFor(targetElement: Element | null): TerminalMenuHandle | null {
  const terminalHost = targetElement?.closest('[data-terminal]')
  return terminalHost ? (terminalMenuHandleRegistry.get(terminalHost) ?? null) : null
}
