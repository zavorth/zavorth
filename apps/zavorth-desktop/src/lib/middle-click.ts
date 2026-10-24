import type * as React from 'react'

const MIDDLE_MOUSE_BUTTON = 1

export const isMetaClose = (event: { button: number; metaKey: boolean }): boolean =>
  event.button === 0 && event.metaKey

let pointerDownTargetElement: EventTarget | null = null

export function middleClickHandlers(action: (() => void) | undefined) {
  return {
    onMouseDown: (event: React.MouseEvent) => {
      if (event.button === MIDDLE_MOUSE_BUTTON) {
        event.preventDefault()
      }
    },

    onPointerDown: (event: React.PointerEvent) => {
      if (event.button === MIDDLE_MOUSE_BUTTON) {
        pointerDownTargetElement = action ? event.currentTarget : null
      }
    },

    onPointerUp: (event: React.PointerEvent) => {
      if (event.button !== MIDDLE_MOUSE_BUTTON) {
        return
      }

      const isArmed = pointerDownTargetElement === event.currentTarget
      pointerDownTargetElement = null

      if (isArmed) {
        action?.()
      }
    }
  }
}
