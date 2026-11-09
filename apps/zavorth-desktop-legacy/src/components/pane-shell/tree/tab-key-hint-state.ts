import { atom } from 'nanostores'
import { useEffect } from 'react'
import { isMacPlatform } from '@/lib/platform'
import { $capture } from '@/store/keybinds'

export const $heldTabModifier = atom<boolean>(false)

export function useTabKeyHints(): void {
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | undefined
    let isModifierActive = false

    const resetModifierState = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer)
      }
      isModifierActive = false
      $heldTabModifier.set(false)
    }

    const handleKeyEvaluation = (event: KeyboardEvent) => {
      const isTargetHeld = isMacPlatform()
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey

      const isInterrupted =
        !isTargetHeld ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing ||
        $capture.get()

      if (isInterrupted) {
        resetModifierState()
      } else if (!isModifierActive) {
        isModifierActive = true
        debounceTimer = setTimeout(() => {
          $heldTabModifier.set(true)
        }, 400)
      }
    }

    window.addEventListener('keydown', handleKeyEvaluation, true)
    window.addEventListener('keyup', handleKeyEvaluation, true)
    window.addEventListener('blur', resetModifierState)
    const unsubscribeCapture = $capture.listen(resetModifierState)

    return () => {
      resetModifierState()
      unsubscribeCapture()
      window.removeEventListener('keydown', handleKeyEvaluation, true)
      window.removeEventListener('keyup', handleKeyEvaluation, true)
      window.removeEventListener('blur', resetModifierState)
    }
  }, [])
}
