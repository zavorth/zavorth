import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react'

import { isElementInHiddenPane, PANE_HIDDEN_ATTR } from '@/components/pane-shell/pane-visibility'
import { $layoutTree } from '@/components/pane-shell/tree/store'
import { markRightPanePerf } from '@/debug/right-pane-events'
import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'
import { $paneStates } from '@/store/panes'

import { $terminalTakeover } from '../store'

import { ensureTerminal } from './terminals'
import { TerminalWorkspace } from './workspace'

const $terminalHostSlot = atom<HTMLElement | null>(null)

const DEFAULT_SLOT_CLASS = 'relative flex min-h-0 min-w-0 flex-1 flex-col'

export function TerminalSlot({ className = DEFAULT_SLOT_CLASS }: { className?: string }): ReactElement {
  const slotRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const element = slotRef.current
    if (!element) {
      return
    }

    $terminalHostSlot.set(element)

    return () => {
      if ($terminalHostSlot.get() === element) {
        $terminalHostSlot.set(null)
      }
    }
  }, [])

  return <div className={className} data-terminal-slot="" ref={slotRef} />
}

interface PersistentTerminalProps {
  onAddSelectionToChat: (text: string, label?: string) => void
}

interface TerminalBoundingRect {
  height: number
  hidden: boolean
  left: number
  top: number
  width: number
}

const areRectanglesIdentical = (first: TerminalBoundingRect | null, second: TerminalBoundingRect): boolean =>
  Boolean(
    first &&
      first.hidden === second.hidden &&
      first.top === second.top &&
      first.left === second.left &&
      first.width === second.width &&
      first.height === second.height
  )

export function PersistentTerminal({ onAddSelectionToChat }: PersistentTerminalProps): ReactElement {
  const currentSlot = useStore($terminalHostSlot)
  const isTerminalTakeoverActive = useStore($terminalTakeover)
  const [cachedRect, setCachedRect] = useState<TerminalBoundingRect | null>(null)
  const [isReadyForRender, setIsReadyForRender] = useState(false)
  const [isTerminalMounted, setIsTerminalMounted] = useState(false)

  useEffect(() => {
    if (isTerminalTakeoverActive && isReadyForRender) {
      setIsTerminalMounted(true)
      ensureTerminal()
    }
  }, [isTerminalTakeoverActive, isReadyForRender])

  useLayoutEffect(() => {
    if (!currentSlot) {
      setCachedRect(null)
      return
    }

    let lastKnownRect: TerminalBoundingRect | null = null
    let animationFrameHandle = 0
    let isTrackingStopped = false
    let pendingMeasureReason = 'initial'
    let pauseLoopController: ReturnType<typeof createRendererLoopPauseController> | null = null

    const isRendererLoopPaused = () =>
      pauseLoopController?.isPaused() ?? document.visibilityState === 'hidden'

    const clearActiveFrame = () => {
      if (animationFrameHandle !== 0) {
        window.cancelAnimationFrame(animationFrameHandle)
        animationFrameHandle = 0
      }
    }

    const synchronizeHiddenState = () => {
      const isHidden = isElementInHiddenPane(currentSlot)
      if (lastKnownRect && lastKnownRect.hidden !== isHidden) {
        lastKnownRect = { ...lastKnownRect, hidden: isHidden }
        setCachedRect(lastKnownRect)
      }
    }

    const performMeasurement = (reason: string): boolean => {
      if (isRendererLoopPaused()) {
        synchronizeHiddenState()
        return false
      }

      markRightPanePerf('terminal-measure', reason)
      const clientRect = currentSlot.getBoundingClientRect()
      const normalizedTop = Math.floor(clientRect.top)
      const normalizedLeft = Math.floor(clientRect.left)

      const measuredRect: TerminalBoundingRect = {
        height: Math.ceil(clientRect.bottom) - normalizedTop,
        hidden: isElementInHiddenPane(currentSlot),
        left: normalizedLeft,
        top: normalizedTop,
        width: Math.ceil(clientRect.right) - normalizedLeft
      }

      if (!areRectanglesIdentical(lastKnownRect, measuredRect)) {
        lastKnownRect = measuredRect
        setCachedRect(measuredRect)

        if (measuredRect.width > 0 && measuredRect.height > 0) {
          setIsReadyForRender(true)
        }

        return true
      }

      return false
    }

    const queueMeasurement = (reason = 'unknown') => {
      if (isTrackingStopped) {
        return
      }

      if (isRendererLoopPaused()) {
        synchronizeHiddenState()
        return
      }

      if (animationFrameHandle !== 0) {
        return
      }

      pendingMeasureReason = reason
      animationFrameHandle = window.requestAnimationFrame(() => {
        animationFrameHandle = 0
        const activeReason = pendingMeasureReason

        if (performMeasurement(activeReason)) {
          queueMeasurement('settle')
        }
      })
    }

    const handleVisibilityTransition = () => {
      if (isRendererLoopPaused()) {
        clearActiveFrame()
        synchronizeHiddenState()
        return
      }

      queueMeasurement('visibility')
    }

    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            queueMeasurement('resize-observer')
          })

    const domMutationObserver =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            queueMeasurement('ancestor-mutation')
          })

    pauseLoopController = createRendererLoopPauseController(handleVisibilityTransition, {
      pauseWhenUnfocused: true
    })

    if (performMeasurement('initial')) {
      queueMeasurement('settle')
    }

    resizeObserver?.observe(currentSlot)

    const handleScrollEvent = () => queueMeasurement('scroll')
    const activeScrollTargets: Array<HTMLElement | Window> = [window]
    window.addEventListener('scroll', handleScrollEvent)

    for (let node: HTMLElement | null = currentSlot; node; node = node.parentElement) {
      domMutationObserver?.observe(node, {
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-state', PANE_HIDDEN_ATTR],
        attributes: true,
        childList: true,
        subtree: false
      })
      node.addEventListener('scroll', handleScrollEvent)
      activeScrollTargets.push(node)
    }

    const unsubscribeLayout = $layoutTree.listen(() => queueMeasurement('layout-tree'))
    const unsubscribePanes = $paneStates.listen(() => queueMeasurement('pane-state'))

    const handleWindowResize = () => queueMeasurement('window-resize')
    window.addEventListener('resize', handleWindowResize)

    return () => {
      isTrackingStopped = true
      clearActiveFrame()
      resizeObserver?.disconnect()
      domMutationObserver?.disconnect()
      unsubscribeLayout()
      unsubscribePanes()
      window.removeEventListener('resize', handleWindowResize)
      activeScrollTargets.forEach(target => target.removeEventListener('scroll', handleScrollEvent))
      pauseLoopController?.dispose()
    }
  }, [currentSlot])

  const isTerminalVisible = Boolean(
    cachedRect && !cachedRect.hidden && cachedRect.width > 0 && cachedRect.height > 0
  )

  const containerStyle: CSSProperties = {
    backgroundColor: 'var(--ui-terminal-surface-background)',
    contain: 'layout size paint',
    display: 'flex',
    flexDirection: 'column',
    height: cachedRect?.height ?? 0,
    left: cachedRect?.left ?? 0,
    opacity: isTerminalVisible ? 1 : 0,
    pointerEvents: isTerminalVisible ? 'auto' : 'none',
    position: 'fixed',
    top: cachedRect?.top ?? 0,
    visibility: isTerminalVisible ? 'visible' : 'hidden',
    width: cachedRect?.width ?? 0,
    zIndex: 4
  }

  return (
    <div aria-hidden={!isTerminalVisible} data-persistent-terminal="" style={containerStyle}>
      {isTerminalMounted && <TerminalWorkspace onAddSelectionToChat={onAddSelectionToChat} />}
    </div>
  )
}
