import type * as React from 'react'

const MIDDLE_MOUSE_BUTTON = 1

export const isMetaClose = (event: { button: number; metaKey: boolean }): boolean =>
  event.button === 0 && event.metaKey

let activePressTarget: EventTarget | null = null

export function middleClickHandlers(onAction: (() => void) | undefined) {
  return {
    onMouseDown: (event: React.MouseEvent) => {
      if (event.button === MIDDLE_MOUSE_BUTTON) {
        event.preventDefault()
      }
    },

    onPointerDown: (event: React.PointerEvent) => {
      if (event.button === MIDDLE_MOUSE_BUTTON) {
        activePressTarget = onAction ? event.currentTarget : null
      }
    },

    onPointerUp: (event: React.PointerEvent) => {
      if (event.button !== MIDDLE_MOUSE_BUTTON) {
        return
      }

      const isArmed = activePressTarget === event.currentTarget
      activePressTarget = null

      if (isArmed) {
        onAction?.()
      }
    }
  }
}
