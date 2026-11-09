import { isComposerChord } from '@/lib/keybinds/chords'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'
import { requestComposerFocus } from './focus'

export class ComposerFocusChordDispatcher {
  public static canDispatchChord(keyboardEvent: KeyboardEvent): boolean {
    if (keyboardEvent.defaultPrevented) {
      return false
    }

    if (!isComposerChord(keyboardEvent)) {
      return false
    }

    if (composerFocusBlockedBySurface()) {
      return false
    }

    return true
  }

  public static dispatch(keyboardEvent: KeyboardEvent): boolean {
    if (!this.canDispatchChord(keyboardEvent)) {
      return false
    }

    keyboardEvent.preventDefault()
    requestComposerFocus('active')
    return true
  }
}

export function handleComposerFocusChord(event: KeyboardEvent): void {
  ComposerFocusChordDispatcher.dispatch(event)
}
