/**
 * When Space means "play", and when it means "type a space".
 *
 * The map is a canvas, so nothing on it owns Space natively. But the keydown
 * listener is global, which means it also sees every space typed into the
 * composer, every space that activates a focused button, and every space a
 * menu uses to pick an item. This predicate is the whole policy: anything
 * interactive keeps the key, everything else toggles playback.
 */
export function shouldIgnorePlaybackHotkey(
  event: Pick<KeyboardEvent, 'code' | 'defaultPrevented' | 'key' | 'target'>,
  activeElement: Element | null,
): boolean {
  if (event.code !== 'Space' && event.key !== ' ') {
    return true;
  }

  if (event.defaultPrevented) {
    return true;
  }

  const focused = activeElement as HTMLElement | null;
  const focusedTag = focused?.tagName;
  const isEditable =
    focused !== null &&
    (focused.isContentEditable === true ||
      (focused.getAttribute('contenteditable') !== null &&
        focused.getAttribute('contenteditable') !== 'false'));

  if (
    focusedTag === 'INPUT' ||
    focusedTag === 'TEXTAREA' ||
    focusedTag === 'BUTTON' ||
    focusedTag === 'SELECT' ||
    isEditable
  ) {
    return true;
  }

  const target = event.target as HTMLElement | null;

  return Boolean(target?.closest?.('[role=menu]') ?? focused?.closest?.('[role=menu]'));
}
