import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react'

import {
  POPOUT_ESTIMATED_HEIGHT,
  POPOUT_WIDTH_REM,
  type PopoutBounds,
  type PopoutPosition,
  type PopoutSize,
  readPopoutBounds,
  setComposerPopoutPosition
} from '@/store/composer-popout'

const LONG_PRESS_MS = 360
const LONG_PRESS_MOVE_TOLERANCE = 10
const PEEL_OUT_PX = 16
const DOCK_ZONE_BOTTOM_PX = 72
const DOCK_ZONE_CENTER_TOLERANCE_PX = 150
const DOCK_VERTICAL_FALLOFF_PX = 260
const DOCK_HORIZONTAL_FALLOFF_PX = 220

interface PressState {
  armed: boolean
  mode: 'dock' | 'float'
  pointerId: number
  startBottom: number
  startRight: number
  startX: number
  startY: number
}

interface ComposerPopoutGesturesOptions {
  composerRef: RefObject<HTMLFormElement | null>
  onDock: () => void
  onPopOut: () => void
  poppedOut: boolean
  position: PopoutPosition
}

function gestureTargetOk(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false
  }

  return !target.closest(
    'button, a, input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-slot="composer-rich-input"], [role="menuitem"], [data-radix-popper-content-wrapper]'
  )
}

function isDockDragPlatform(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('[data-slot="composer-drag-region"]'))
}

function isFloatDragPlatform(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false
  }

  if (!target.closest('[data-slot="composer-root"][data-popped-out]')) {
    return false
  }

  if (target.closest('[data-slot="composer-surface"], [data-slot="composer-rich-input"]')) {
    return false
  }

  return gestureTargetOk(target)
}

function dockProximityOf(rect: DOMRect, area?: PopoutBounds) {
  const effectiveArea = area ?? { bottom: window.innerHeight, left: 0, right: window.innerWidth, top: 0 }
  const horizontalOffset = Math.abs(rect.left + rect.width / 2 - (effectiveArea.left + effectiveArea.right) / 2)
  const verticalGap = effectiveArea.bottom - DOCK_ZONE_BOTTOM_PX - rect.bottom

  const verticalRatio = verticalGap <= 0 ? 1 : Math.max(0, 1 - verticalGap / DOCK_VERTICAL_FALLOFF_PX)
  const horizontalRatio =
    horizontalOffset <= DOCK_ZONE_CENTER_TOLERANCE_PX
      ? 1
      : Math.max(0, 1 - (horizontalOffset - DOCK_ZONE_CENTER_TOLERANCE_PX) / DOCK_HORIZONTAL_FALLOFF_PX)

  return verticalRatio * horizontalRatio
}

const clampOffset = (val: number, limit: number) => Math.min(Math.max(0, val), limit)

function popoutPositionUnderPointer(
  clientX: number,
  clientY: number,
  grabX: number,
  grabY: number,
  boxWidth: number,
  boxHeight: number
): PopoutPosition {
  return {
    bottom: window.innerHeight - clientY + grabY - boxHeight,
    right: window.innerWidth - clientX + grabX - boxWidth
  }
}

export function useComposerPopoutGestures({
  composerRef,
  onDock,
  onPopOut,
  poppedOut,
  position
}: ComposerPopoutGesturesOptions) {
  const [dragging, setDragging] = useState(false)
  const [dockProximity, setDockProximity] = useState(0)

  const pressStateRef = useRef<PressState | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const livePositionRef = useRef(position)
  livePositionRef.current = position

  const onPopOutCallbackRef = useRef(onPopOut)
  onPopOutCallbackRef.current = onPopOut

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }, [])

  const resetCurrentGesture = useCallback(() => {
    clearLongPressTimer()
    pressStateRef.current = null
    setDragging(false)
    setDockProximity(0)
  }, [clearLongPressTimer])

  const beginFloatDrag = useCallback(
    (activePress: PressState, clientX: number, clientY: number, nextPos: PopoutPosition, size?: PopoutSize) => {
      clearLongPressTimer()

      const clampedPos = setComposerPopoutPosition(nextPos, { size })
      livePositionRef.current = clampedPos

      activePress.mode = 'float'
      activePress.armed = true
      activePress.startBottom = clampedPos.bottom
      activePress.startRight = clampedPos.right
      activePress.startX = clientX
      activePress.startY = clientY

      setDragging(true)
    },
    [clearLongPressTimer]
  )

  const peelOffFromDock = useCallback(
    (activePress: PressState, clientX: number, clientY: number) => {
      const composerElement = composerRef.current
      if (!composerElement) {
        return
      }

      const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const elementRect = composerElement.getBoundingClientRect()
      const effectiveWidth = POPOUT_WIDTH_REM * rootFontSize
      const effectiveHeight = POPOUT_ESTIMATED_HEIGHT
      const initialGrabX = clampOffset(activePress.startX - elementRect.left, effectiveWidth)
      const initialGrabY = clampOffset(activePress.startY - elementRect.top, effectiveHeight)
      const calculatedPosition = popoutPositionUnderPointer(
        clientX,
        clientY,
        initialGrabX,
        initialGrabY,
        effectiveWidth,
        effectiveHeight
      )

      beginFloatDrag(activePress, clientX, clientY, calculatedPosition, {
        height: effectiveHeight,
        width: effectiveWidth
      })
      onPopOutCallbackRef.current()
    },
    [beginFloatDrag, composerRef]
  )

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !gestureTargetOk(event.target)) {
        return
      }

      if (poppedOut && isFloatDragPlatform(event.target)) {
        pressStateRef.current = {
          armed: true,
          mode: 'float',
          pointerId: event.pointerId,
          startBottom: livePositionRef.current.bottom,
          startRight: livePositionRef.current.right,
          startX: event.clientX,
          startY: event.clientY
        }
        setDragging(true)
        return
      }

      if (!poppedOut && !isDockDragPlatform(event.target)) {
        return
      }

      pressStateRef.current = {
        armed: false,
        mode: poppedOut ? 'float' : 'dock',
        pointerId: event.pointerId,
        startBottom: livePositionRef.current.bottom,
        startRight: livePositionRef.current.right,
        startX: event.clientX,
        startY: event.clientY
      }

      clearLongPressTimer()

      if (poppedOut) {
        longPressTimerRef.current = window.setTimeout(() => {
          const currentState = pressStateRef.current
          if (!currentState || currentState.armed) {
            return
          }

          currentState.armed = true
          setDragging(true)
        }, LONG_PRESS_MS)
      }
    },
    [clearLongPressTimer, poppedOut]
  )

  useEffect(() => {
    let animationFrameHandle: number | null = null
    let pendingCoordinates: { x: number; y: number } | null = null

    const cancelScheduledFrame = () => {
      if (animationFrameHandle !== null) {
        cancelAnimationFrame(animationFrameHandle)
        animationFrameHandle = null
      }
    }

    const flushCoordinates = () => {
      animationFrameHandle = null
      const currentPress = pressStateRef.current

      if (!currentPress?.armed || currentPress.mode !== 'float' || !pendingCoordinates) {
        return
      }

      const composerElement = composerRef.current
      const dimensionSize = composerElement
        ? { height: composerElement.offsetHeight, width: composerElement.offsetWidth }
        : undefined
      const targetBounds = readPopoutBounds(composerElement)

      livePositionRef.current = setComposerPopoutPosition(
        {
          bottom: currentPress.startBottom - (pendingCoordinates.y - currentPress.startY),
          right: currentPress.startRight - (pendingCoordinates.x - currentPress.startX)
        },
        { size: dimensionSize }
      )

      if (composerElement) {
        setDockProximity(dockProximityOf(composerElement.getBoundingClientRect(), targetBounds))
      }
    }

    const handlePointerMove = (event: PointerEvent) => {
      const activePress = pressStateRef.current
      if (!activePress || event.pointerId !== activePress.pointerId) {
        return
      }

      if (!activePress.armed) {
        const deltaX = event.clientX - activePress.startX
        const deltaY = event.clientY - activePress.startY

        if (activePress.mode === 'dock') {
          if (-deltaY > PEEL_OUT_PX && -deltaY > Math.abs(deltaX)) {
            peelOffFromDock(activePress, event.clientX, event.clientY)
          } else if (Math.abs(deltaX) > PEEL_OUT_PX || deltaY > LONG_PRESS_MOVE_TOLERANCE) {
            resetCurrentGesture()
          }
        } else if (Math.abs(deltaX) > LONG_PRESS_MOVE_TOLERANCE || Math.abs(deltaY) > LONG_PRESS_MOVE_TOLERANCE) {
          resetCurrentGesture()
        }

        return
      }

      if (activePress.mode !== 'float') {
        return
      }

      event.preventDefault()
      pendingCoordinates = { x: event.clientX, y: event.clientY }
      animationFrameHandle ??= requestAnimationFrame(flushCoordinates)
    }

    const handlePointerUp = (event: PointerEvent) => {
      const activePress = pressStateRef.current
      if (!activePress || event.pointerId !== activePress.pointerId) {
        return
      }

      cancelScheduledFrame()

      if (activePress.armed && activePress.mode === 'float') {
        const composerElement = composerRef.current
        const elementRect = composerElement?.getBoundingClientRect()
        const targetBounds = readPopoutBounds(composerElement)

        if (elementRect && dockProximityOf(elementRect, targetBounds) >= 1) {
          onDock()
        } else {
          const dimensionSize = composerElement
            ? { height: composerElement.offsetHeight, width: composerElement.offsetWidth }
            : undefined
          setComposerPopoutPosition(livePositionRef.current, { persist: true, size: dimensionSize })
        }
      }

      resetCurrentGesture()
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)

    return () => {
      cancelScheduledFrame()
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [composerRef, onDock, peelOffFromDock, resetCurrentGesture])

  useEffect(() => clearLongPressTimer, [clearLongPressTimer])

  return { dockProximity, dragging, onPointerDown }
}
