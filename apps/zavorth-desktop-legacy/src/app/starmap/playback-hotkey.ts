export function shouldIgnorePlaybackHotkey(
  event: Pick<KeyboardEvent, 'code' | 'defaultPrevented' | 'key' | 'target'>,
  activeElement: Element | null
): boolean {
  if (event.code !== 'Space' && event.key !== ' ') {
    return true
  }

  if (event.defaultPrevented) {
    return true
  }

  const activeHtmlElement = activeElement as HTMLElement | null
  const elementName = activeHtmlElement?.tagName

  if (
    elementName === 'INPUT' ||
    elementName === 'TEXTAREA' ||
    elementName === 'BUTTON' ||
    activeHtmlElement?.isContentEditable
  ) {
    return true
  }

  const targetElement = event.target as HTMLElement | null

  if (
    targetElement?.closest?.('[role=menu]') ||
    activeHtmlElement?.closest?.('[role=menu]')
  ) {
    return true
  }

  return false
}
