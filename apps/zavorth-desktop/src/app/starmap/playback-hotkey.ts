export function shouldIgnorePlaybackHotkey(
  keyboardEvent: Pick<KeyboardEvent, 'code' | 'defaultPrevented' | 'key' | 'target'>,
  activeElement: Element | null
): boolean {
  if (keyboardEvent.code !== 'Space' && keyboardEvent.key !== ' ') {
    return true
  }

  if (keyboardEvent.defaultPrevented) {
    return true
  }

  const htmlElement = activeElement as HTMLElement | null
  const elementTag = htmlElement?.tagName

  if (elementTag === 'INPUT' || elementTag === 'TEXTAREA' || elementTag === 'BUTTON' || htmlElement?.isContentEditable) {
    return true
  }

  const eventTarget = keyboardEvent.target as HTMLElement | null

  if (eventTarget?.closest?.('[role=menu]') || htmlElement?.closest?.('[role=menu]')) {
    return true
  }

  return false
}
