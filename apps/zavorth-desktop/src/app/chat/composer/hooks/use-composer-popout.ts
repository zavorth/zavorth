import { useStore } from '@nanostores/react'
import { type RefObject, useCallback, useLayoutEffect, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { triggerHaptic } from '@/lib/haptics'
import {
  $composerPopout,
  $composerPopoutGesturesEnabled,
  clampPopoutPosition,
  type PopoutPosition,
  setComposerPoppedOut
} from '@/store/composer-popout'
import { isSecondaryWindow } from '@/store/windows'

import { claimFloatingComposer } from '../floating-target'
import { requestComposerFocus } from '../focus'
import { useComposerSurfaceId } from '../scope'
import { useComposerVisible } from '../visibility'

import { useComposerPopoutGestures } from './use-popout-drag'

interface UseComposerPopoutOptions {
  composerRef: RefObject<HTMLFormElement | null>
}

function usePopoutPlacement(
  composerRef: RefObject<HTMLFormElement | null>,
  intent: PopoutPosition,
  dragging: boolean,
  poppedOut: boolean
): PopoutPosition {
  const [placement, setPlacement] = useState(intent)
  const isVisible = useComposerVisible()
  const isLive = poppedOut && isVisible && !dragging

  const recalculateClampedBounds = useCallback(() => {
    const element = composerRef.current
    if (!element) {
      return
    }

    const currentSize = { height: element.offsetHeight, width: element.offsetWidth }
    const nextPosition = clampPopoutPosition($composerPopout.get().position, currentSize)

    setPlacement(previous =>
      previous.bottom === nextPosition.bottom && previous.right === nextPosition.right ? previous : nextPosition
    )
  }, [composerRef])

  useResizeObserver(
    useCallback(() => {
      if (isLive) {
        recalculateClampedBounds()
      }
    }, [isLive, recalculateClampedBounds]),
    composerRef
  )

  useLayoutEffect(() => {
    if (!isLive) {
      return undefined
    }

    recalculateClampedBounds()
    const frameId = requestAnimationFrame(recalculateClampedBounds)
    window.addEventListener('resize', recalculateClampedBounds)

    return () => {
      cancelAnimationFrame(frameId)
      window.removeEventListener('resize', recalculateClampedBounds)
    }
  }, [intent, isLive, recalculateClampedBounds])

  return dragging ? intent : placement
}

export function useComposerPopout({ composerRef }: UseComposerPopoutOptions) {
  const activeSurfaceId = useComposerSurfaceId()
  const areGesturesEnabled = useStore($composerPopoutGesturesEnabled)
  const isPopoutPermitted = areGesturesEnabled && !isSecondaryWindow()
  const popoutState = useStore($composerPopout)
  const isPoppedOut = popoutState.poppedOut && isPopoutPermitted

  const handleComposerPopOut = useCallback(() => {
    triggerHaptic('open')

    if (activeSurfaceId) {
      claimFloatingComposer(activeSurfaceId)
    }

    setComposerPoppedOut(true)
    requestComposerFocus()
  }, [activeSurfaceId])

  const handleComposerDock = useCallback(() => {
    triggerHaptic('success')
    setComposerPoppedOut(false)
  }, [])

  const handleComposerToggle = useCallback(() => {
    isPoppedOut ? handleComposerDock() : handleComposerPopOut()
  }, [handleComposerDock, handleComposerPopOut, isPoppedOut])

  const {
    dockProximity,
    dragging,
    onPointerDown: onComposerGesturePointerDown
  } = useComposerPopoutGestures({
    composerRef,
    onDock: handleComposerDock,
    onPopOut: handleComposerPopOut,
    poppedOut: isPoppedOut,
    position: popoutState.position
  })

  const popoutPosition = usePopoutPlacement(composerRef, popoutState.position, dragging, isPoppedOut)

  return {
    dockProximity,
    dragging,
    handleComposerToggle,
    onComposerGesturePointerDown,
    popoutAllowed: isPopoutPermitted,
    popoutPosition,
    poppedOut: isPoppedOut
  }
}
