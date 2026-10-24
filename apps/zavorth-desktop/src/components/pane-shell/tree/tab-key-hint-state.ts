import { atom } from 'nanostores'
import { useEffect } from 'react'

import { isMacPlatform } from '@/lib/platform'
import { $capture } from '@/store/keybinds'

export const $heldTabModifier = atom(false)

export function useTabKeyHints(): void {
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | undefined
    let isKeyDown = false

    const resetState = () => {
      clearTimeout(debounceTimer)
      isKeyDown = false
      $heldTabModifier.set(false)
    }

    const handleKeySync = (event: KeyboardEvent) => {
      const isPrimaryModifierHeld = isMacPlatform()
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey

      if (!isPrimaryModifierHeld || event.altKey || event.shiftKey || event.isComposing || $capture.get()) {
        resetState()
      } else if (!isKeyDown) {
        isKeyDown = true
        debounceTimer = setTimeout(() => $heldTabModifier.set(true), 400)
      }
    }

    window.addEventListener('keydown', handleKeySync, true)
    window.addEventListener('keyup', handleKeySync, true)
    window.addEventListener('blur', resetState)
    const unsubscribeCapture = $capture.listen(resetState)

    return () => {
      resetState()
      unsubscribeCapture()
      window.removeEventListener('keydown', handleKeySync, true)
      window.removeEventListener('keyup', handleKeySync, true)
      window.removeEventListener('blur', resetState)
    }
  }, [])
}
