import { type RefObject, useEffect } from 'react'
import { focusComposerInput } from '@/app/chat/composer/focus'
import { RICH_INPUT_SLOT } from '@/app/chat/composer/rich-editor'

const INTERACTIVE_ELEMENTS_SELECTOR =
  'a[href], button, input, textarea, select, [contenteditable], [role="button"], [role="link"]'

export function useHudThreadFocus(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const rootElement = rootRef.current
    if (!rootElement) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0) {
        return
      }

      const eventTarget = event.target
      if (!(eventTarget instanceof Element)) {
        return
      }

      if (!eventTarget.closest('[data-slot="composer-bounds"]')) {
        return
      }

      if (eventTarget.closest(INTERACTIVE_ELEMENTS_SELECTOR)) {
        return
      }

      event.preventDefault()
      focusComposerInput(
        rootElement.querySelector<HTMLElement>(`[data-slot="${RICH_INPUT_SLOT}"]`)
      )
    }

    rootElement.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      rootElement.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [rootRef])
}
