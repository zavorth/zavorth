import { isComposerChord } from '@/lib/keybinds/chords'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'

import { requestComposerFocus } from './focus'

export function handleComposerFocusChord(event: KeyboardEvent): void {
  if (event.defaultPrevented || !isComposerChord(event)) {
    return
  }

  if (composerFocusBlockedBySurface()) {
    return
  }

  event.preventDefault()
  requestComposerFocus('active')
}
