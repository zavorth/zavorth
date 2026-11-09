import { useEffect, useRef } from 'react'
import { triggerHaptic } from '@/lib/haptics'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'
import { type ComposerTarget, getActiveComposer } from '../focus'

export interface UseComposerEscCancelOptions {
  readonly awaitingInput: boolean
  readonly busy: boolean
  readonly onCancel: () => unknown
  readonly target: ComposerTarget
}

export function useComposerEscCancel({
  awaitingInput,
  busy,
  onCancel,
  target
}: UseComposerEscCancelOptions): void {
  const latestCancellationHandlerRef = useRef<(evt: globalThis.KeyboardEvent) => void>(() => {})

  latestCancellationHandlerRef.current = (keyboardEvent: globalThis.KeyboardEvent) => {
    if (keyboardEvent.key !== 'Escape' || keyboardEvent.defaultPrevented || !busy || awaitingInput) {
      return
    }

    if (getActiveComposer() !== target) {
      return
    }

    const currentlyFocusedNode = document.activeElement as HTMLElement | null
    if (
      currentlyFocusedNode &&
      (currentlyFocusedNode.tagName === 'INPUT' ||
        currentlyFocusedNode.tagName === 'TEXTAREA' ||
        currentlyFocusedNode.isContentEditable)
    ) {
      return
    }

    if (composerFocusBlockedBySurface()) {
      return
    }

    keyboardEvent.preventDefault()
    triggerHaptic('cancel')
    void Promise.resolve(onCancel())
  }

  useEffect(() => {
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      latestCancellationHandlerRef.current(event)
    }

    window.addEventListener('keydown', handleWindowKeyDown)
    return () => window.removeEventListener('keydown', handleWindowKeyDown)
  }, [])
}
