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

export interface UseComposerPopoutOptions {
  readonly composerRef: RefObject<HTMLFormElement | null>
}

function usePopoutCoordinateTracking(
  composerRef: RefObject<HTMLFormElement | null>,
  intendedPosition: PopoutPosition,
  isDragging: boolean,
  isPoppedOut: boolean
): PopoutPosition {
  const [activePlacement, setActivePlacement] = useState<PopoutPosition>(intendedPosition)
  const isSurfaceVisible = useComposerVisible()
  const isActivelyTracking = isPoppedOut && isSurfaceVisible && !isDragging

  const recalculateClampedBounds = useCallback(() => {
    const containerNode = composerRef.current
    if (!containerNode) {
      return
    }

    const currentDimensions = {
      height: containerNode.offsetHeight,
      width: containerNode.offsetWidth
    }
    const nextClamped = clampPopoutPosition($composerPopout.get().position, currentDimensions)

    setActivePlacement(prev =>
      prev.bottom === nextClamped.bottom && prev.right === nextClamped.right ? prev : nextClamped
    )
  }, [composerRef])

  useResizeObserver(
    useCallback(() => {
      if (isActivelyTracking) {
        recalculateClampedBounds()
      }
    }, [isActivelyTracking, recalculateClampedBounds]),
    composerRef
  )

  useLayoutEffect(() => {
    if (!isActivelyTracking) {
      return undefined
    }

    recalculateClampedBounds()
    const animationFrameId = requestAnimationFrame(recalculateClampedBounds)
    window.addEventListener('resize', recalculateClampedBounds)

    return () => {
      cancelAnimationFrame(animationFrameId)
      window.removeEventListener('resize', recalculateClampedBounds)
    }
  }, [intendedPosition, isActivelyTracking, recalculateClampedBounds])

  return isDragging ? intendedPosition : activePlacement
}

export function useComposerPopout({ composerRef }: UseComposerPopoutOptions) {
  const surfaceIdentifier = useComposerSurfaceId()
  const areGesturesActive = useStore($composerPopoutGesturesEnabled)
  const popoutAllowed = areGesturesActive && !isSecondaryWindow()
  const activePopoutState = useStore($composerPopout)
  const isPoppedOut = activePopoutState.poppedOut && popoutAllowed

  const handleComposerPopOut = useCallback(() => {
    triggerHaptic('open')

    if (surfaceIdentifier) {
      claimFloatingComposer(surfaceIdentifier)
    }

    setComposerPoppedOut(true)
    requestComposerFocus()
  }, [surfaceIdentifier])

  const handleComposerDock = useCallback(() => {
    triggerHaptic('success')
    setComposerPoppedOut(false)
  }, [])

  const handleComposerToggle = useCallback(() => {
    if (isPoppedOut) {
      handleComposerDock()
    } else {
      handleComposerPopOut()
    }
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
    position: activePopoutState.position
  })

  const popoutPosition = usePopoutCoordinateTracking(
    composerRef,
    activePopoutState.position,
    dragging,
    isPoppedOut
  )

  return {
    dockProximity,
    dragging,
    handleComposerToggle,
    onComposerGesturePointerDown,
    popoutAllowed,
    popoutPosition,
    poppedOut: isPoppedOut
  }
}
