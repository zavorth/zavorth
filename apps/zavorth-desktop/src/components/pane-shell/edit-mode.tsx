import { atom } from 'nanostores'
import { useEffect } from 'react'

import { ESCAPE_PRIORITY, isTopEscapeLayer, pushEscapeLayer } from '@/lib/escape-layers'

export const $layoutEditMode = atom(false)

export function toggleLayoutEditMode(): void {
  $layoutEditMode.set(!$layoutEditMode.get())
}

export function useLayoutEditHotkey(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return
    }

    let unregisterEscapeLayer: (() => void) | null = null

    const unsubscribe = $layoutEditMode.subscribe(isActive => {
      if (isActive && !unregisterEscapeLayer) {
        unregisterEscapeLayer = pushEscapeLayer(ESCAPE_PRIORITY.layoutEdit)
      } else if (!isActive && unregisterEscapeLayer) {
        unregisterEscapeLayer()
        unregisterEscapeLayer = null
      }
    })

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isTopEscapeLayer(ESCAPE_PRIORITY.layoutEdit)) {
        return
      }

      if ($layoutEditMode.get()) {
        event.preventDefault()
        $layoutEditMode.set(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      unsubscribe()
      unregisterEscapeLayer?.()
    }
  }, [enabled])
}
