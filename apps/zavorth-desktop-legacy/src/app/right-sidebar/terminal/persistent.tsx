import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { isElementInHiddenPane, PANE_HIDDEN_ATTR } from '@/components/pane-shell/pane-visibility'
import { $layoutTree } from '@/components/pane-shell/tree/store'
import { markRightPanePerf } from '@/debug/right-pane-events'
import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'
import { $paneStates } from '@/store/panes'
import { $terminalTakeover } from '../store'
import { ensureTerminal } from './terminals'
import { TerminalWorkspace } from './workspace'

const $slot = atom<HTMLElement | null>(null)
const DEFAULT_SLOT_CLASS = 'relative flex min-h-0 min-w-0 flex-1 flex-col'

export function TerminalSlot({ className = DEFAULT_SLOT_CLASS }: { className?: string }): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const element = containerRef.current
    if (!element) {
      return
    }

    $slot.set(element)
    return () => {
      if ($slot.get() === element) {
        $slot.set(null)
      }
    }
  }, [])

  return <div className={className} data-terminal-slot="" ref={containerRef} />
}

export interface PersistentTerminalProps {
  onAddSelectionToChat: (text: string, label?: string) => void
}

interface SurfaceRect {
  hidden: boolean
  top: number
  left: number
  width: number
  height: number
}

const areRectanglesEqual = (a: SurfaceRect | null, b: SurfaceRect): boolean =>
  Boolean(
    a &&
      a.hidden === b.hidden &&
      a.top === b.top &&
      a.left === b.left &&
      a.width === b.width &&
      a.height === b.height
  )

export function PersistentTerminal({
  onAddSelectionToChat
}: PersistentTerminalProps): ReactElement {
  const activeSlot = useStore($slot)
  const isTerminalTakeover = useStore($terminalTakeover)
  const [currentRect, setCurrentRect] = useState<SurfaceRect | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    if (isTerminalTakeover && isReady) {
      setIsMounted(true)
      ensureTerminal()
    }
  }, [isTerminalTakeover, isReady])

  useLayoutEffect(() => {
    if (!activeSlot) {
      setCurrentRect(null)
      return
    }

    let previousRect: SurfaceRect | null = null
    let requestedFrame = 0
    let isTerminated = false
    let currentReason = 'initial'
    let pauseController: ReturnType<typeof createRendererLoopPauseController> | null = null

    const isLoopPaused = () =>
      pauseController?.isPaused() ?? document.visibilityState === 'hidden'

    const cancelPendingFrame = () => {
      if (requestedFrame !== 0) {
        window.cancelAnimationFrame(requestedFrame)
        requestedFrame = 0
      }
    }

    const synchronizeHiddenState = () => {
      const isHidden = isElementInHiddenPane(activeSlot)
      if (previousRect && previousRect.hidden !== isHidden) {
        previousRect = { ...previousRect, hidden: isHidden }
        setCurrentRect(previousRect)
      }
    }

    const evaluateGeometry = (reason: string): boolean => {
      if (isLoopPaused()) {
        synchronizeHiddenState()
        return false
      }

      markRightPanePerf('terminal-measure', reason)
      const boundingBox = activeSlot.getBoundingClientRect()
      const snappedTop = Math.floor(boundingBox.top)
      const snappedLeft = Math.floor(boundingBox.left)

      const computedNext: SurfaceRect = {
        hidden: isElementInHiddenPane(activeSlot),
        top: snappedTop,
        left: snappedLeft,
        width: Math.ceil(boundingBox.right) - snappedLeft,
        height: Math.ceil(boundingBox.bottom) - snappedTop
      }

      if (!areRectanglesEqual(previousRect, computedNext)) {
        previousRect = computedNext
        setCurrentRect(computedNext)

        if (computedNext.width > 0 && computedNext.height > 0) {
          setIsReady(true)
        }
        return true
      }

      return false
    }

    const scheduleMeasurement = (reason = 'unknown') => {
      if (isTerminated) {
        return
      }

      if (isLoopPaused()) {
        synchronizeHiddenState()
        return
      }

      if (requestedFrame !== 0) {
        return
      }

      currentReason = reason
      requestedFrame = window.requestAnimationFrame(() => {
        requestedFrame = 0
        const capturedReason = currentReason

        if (evaluateGeometry(capturedReason)) {
          scheduleMeasurement('settle')
        }
      })
    }

    const handleVisibilityUpdate = () => {
      if (isLoopPaused()) {
        cancelPendingFrame()
        synchronizeHiddenState()
        return
      }
      scheduleMeasurement('visibility')
    }

    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            scheduleMeasurement('resize-observer')
          })

    const mutationObserver =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            scheduleMeasurement('ancestor-mutation')
          })

    pauseController = createRendererLoopPauseController(handleVisibilityUpdate, {
      pauseWhenUnfocused: true
    })

    if (evaluateGeometry('initial')) {
      scheduleMeasurement('settle')
    }

    resizeObserver?.observe(activeSlot)

    const onScroll = () => scheduleMeasurement('scroll')
    const registeredScrollNodes: Array<HTMLElement | Window> = [window]
    window.addEventListener('scroll', onScroll)

    for (let current: HTMLElement | null = activeSlot; current; current = current.parentElement) {
      mutationObserver?.observe(current, {
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-state', PANE_HIDDEN_ATTR],
        attributes: true,
        childList: true,
        subtree: false
      })
      current.addEventListener('scroll', onScroll)
      registeredScrollNodes.push(current)
    }

    const unsubscribeLayout = $layoutTree.listen(() => scheduleMeasurement('layout-tree'))
    const unsubscribePanes = $paneStates.listen(() => scheduleMeasurement('pane-state'))
    const onWindowResize = () => scheduleMeasurement('window-resize')

    window.addEventListener('resize', onWindowResize)

    return () => {
      isTerminated = true
      cancelPendingFrame()
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      unsubscribeLayout()
      unsubscribePanes()
      window.removeEventListener('resize', onWindowResize)
      registeredScrollNodes.forEach(target => target.removeEventListener('scroll', onScroll))
      pauseController?.dispose()
    }
  }, [activeSlot])

  const isVisible = Boolean(
    currentRect && !currentRect.hidden && currentRect.width > 0 && currentRect.height > 0
  )

  const surfaceStyle: CSSProperties = {
    position: 'fixed',
    top: currentRect?.top ?? 0,
    left: currentRect?.left ?? 0,
    width: currentRect?.width ?? 0,
    height: currentRect?.height ?? 0,
    display: 'flex',
    flexDirection: 'column',
    visibility: isVisible ? 'visible' : 'hidden',
    opacity: isVisible ? 1 : 0,
    pointerEvents: isVisible ? 'auto' : 'none',
    zIndex: 4,
    backgroundColor: 'var(--ui-terminal-surface-background)',
    contain: 'layout size paint'
  }

  return (
    <div aria-hidden={!isVisible} data-persistent-terminal="" style={surfaceStyle}>
      {isMounted && <TerminalWorkspace onAddSelectionToChat={onAddSelectionToChat} />}
    </div>
  )
}
