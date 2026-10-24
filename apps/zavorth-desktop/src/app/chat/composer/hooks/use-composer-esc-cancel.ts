import { useEffect, useRef } from 'react'

import { triggerHaptic } from '@/lib/haptics'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'

import { type ComposerTarget, getActiveComposer } from '../focus'

interface UseComposerEscCancelOptions {
  awaitingInput: boolean
  busy: boolean
  onCancel: () => unknown
  target: ComposerTarget
}

export function useComposerEscCancel({ awaitingInput, busy, onCancel, target }: UseComposerEscCancelOptions) {
  const cancelHandlerRef = useRef<(event: globalThis.KeyboardEvent) => void>(() => {})

  cancelHandlerRef.current = (event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !busy || awaitingInput) {
      return
    }

    if (getActiveComposer() !== target) {
      return
    }

    const currentActiveElement = document.activeElement as HTMLElement | null
    if (
      currentActiveElement &&
      (currentActiveElement.tagName === 'INPUT' ||
        currentActiveElement.tagName === 'TEXTAREA' ||
        currentActiveElement.isContentEditable)
    ) {
      return
    }

    if (composerFocusBlockedBySurface()) {
      return
    }

    event.preventDefault()
    triggerHaptic('cancel')
    void Promise.resolve(onCancel())
  }

  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => cancelHandlerRef.current(event)
    window.addEventListener('keydown', handleGlobalKeyDown)

    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [])
}
