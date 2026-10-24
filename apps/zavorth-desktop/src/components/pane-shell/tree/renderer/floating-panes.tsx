import { useStore } from '@nanostores/react'
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react'

import { HUD_SURFACE } from '@/app/floating-hud'
import { TITLEBAR_HEIGHT } from '@/app/shell/titlebar'
import { useOnboardingChatActive } from '@/components/onboarding-chat/assembly'
import { Codicon } from '@/components/ui/codicon'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { useContributions } from '@/contrib/react/use-contributions'
import type { Contribution } from '@/contrib/types'
import { readJson, writeJson } from '@/lib/storage'
import { cn } from '@/lib/utils'

import { $hiddenTreePanes } from '../store'

import {
  anchoredRect,
  clampFloatingRect,
  FLOATING_PLACEMENT,
  floatingPx,
  type FloatingRect,
  type FloatingViewport,
  reflowRect
} from './floating-rect'
import { paneChrome } from './track-model'

const FLOATING_STORAGE_KEY = 'zavorth.workspace.floating_panes.v1'
const DEFAULT_FLOATING_DIMENSIONS = { width: 240, height: 180 }

interface StoredFloatingState {
  x: number
  y: number
  collapsed?: boolean
}

const loadStoredPositions = (): Record<string, StoredFloatingState> =>
  readJson<Record<string, StoredFloatingState>>(FLOATING_STORAGE_KEY) ?? {}

const getLiveViewport = (): FloatingViewport => ({
  width: window.innerWidth,
  height: window.innerHeight,
  top: TITLEBAR_HEIGHT
})

function FloatingPane({ pane }: { pane: Contribution }) {
  const chrome = paneChrome(pane)
  const anchorPosition = chrome.anchor ?? 'top-right'

  const size = {
    width: floatingPx(chrome.width, DEFAULT_FLOATING_DIMENSIONS.width),
    height: floatingPx(chrome.height, DEFAULT_FLOATING_DIMENSIONS.height)
  }

  const [cardRect, setCardRect] = useState<FloatingRect>(() => {
    const cachedState = loadStoredPositions()[pane.id]
    const initialBounds = anchoredRect(anchorPosition, size, getLiveViewport())
    return cachedState ? { ...initialBounds, x: cachedState.x, y: cachedState.y } : initialBounds
  })

  const [isCollapsed, setIsCollapsed] = useState<boolean>(
    () => loadStoredPositions()[pane.id]?.collapsed ?? false
  )

  const activeDragRef = useRef<{ x: number; y: number } | null>(null)
  const currentViewportRef = useRef<FloatingViewport>(getLiveViewport())

  const persistState = useCallback(
    (nextRect: FloatingRect, nextCollapsed: boolean) => {
      writeJson(FLOATING_STORAGE_KEY, {
        ...loadStoredPositions(),
        [pane.id]: { x: nextRect.x, y: nextRect.y, collapsed: nextCollapsed }
      })
    },
    [pane.id]
  )

  const handleWindowResize = useCallback(() => {
    const updatedViewport = getLiveViewport()
    setCardRect(current => reflowRect(current, anchorPosition, currentViewportRef.current, updatedViewport))
    currentViewportRef.current = updatedViewport
  }, [anchorPosition])

  useEffect(() => {
    window.addEventListener('resize', handleWindowResize)
    return () => window.removeEventListener('resize', handleWindowResize)
  }, [handleWindowResize])

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('[data-floating-no-drag]')) {
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    activeDragRef.current = { x: event.clientX, y: event.clientY }
    event.preventDefault()
  }, [])

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const previousCoord = activeDragRef.current
    if (!previousCoord) {
      return
    }

    activeDragRef.current = { x: event.clientX, y: event.clientY }

    setCardRect(current =>
      clampFloatingRect(
        {
          ...current,
          x: current.x + event.clientX - previousCoord.x,
          y: current.y + event.clientY - previousCoord.y
        },
        currentViewportRef.current
      )
    )
  }, [])

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!activeDragRef.current) {
        return
      }

      activeDragRef.current = null
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setCardRect(current => {
        persistState(current, isCollapsed)
        return current
      })
    },
    [isCollapsed, persistState]
  )

  const toggleCollapsedState = (): void => {
    setIsCollapsed(current => {
      const next = !current
      persistState(cardRect, next)
      return next
    })
  }

  return (
    <div
      className={cn('pointer-events-auto fixed z-45 flex flex-col overflow-hidden', HUD_SURFACE)}
      data-floating-pane={pane.id}
      style={{
        left: cardRect.x,
        top: cardRect.y,
        width: size.width,
        height: isCollapsed ? undefined : size.height
      }}
    >
      <header
        className="flex shrink-0 cursor-grab items-center justify-between gap-2 px-2.5 py-1.5 text-[0.6875rem] text-(--ui-text-secondary) select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{ touchAction: 'none' }}
      >
        <span className="truncate font-medium">{pane.title ?? pane.id}</span>
        <button
          className="rounded p-0.5 text-(--ui-text-quaternary) transition-colors hover:text-(--ui-text-primary)"
          data-floating-no-drag=""
          onClick={toggleCollapsedState}
          type="button"
        >
          <Codicon name={isCollapsed ? 'chevron-up' : 'chevron-down'} size="0.75rem" />
        </button>
      </header>

      {!isCollapsed && (
        <div className="min-h-0 flex-1 overflow-auto">
          <ContribBoundary id={pane.id}>
            {pane.render && <ContribRender render={pane.render} />}
          </ContribBoundary>
        </div>
      )}
    </div>
  )
}

export function FloatingPanes() {
  const contributionsList = useContributions('panes')
  const hiddenPanes = useStore($hiddenTreePanes)
  const isOnboardingActive = useOnboardingChatActive()

  const visibleFloatingPanes = isOnboardingActive
    ? []
    : contributionsList.filter(
        pane => paneChrome(pane).placement === FLOATING_PLACEMENT && !hiddenPanes.has(pane.id)
      )

  if (visibleFloatingPanes.length === 0) {
    return null
  }

  return (
    <>
      {visibleFloatingPanes.map(item => (
        <FloatingPane key={`${item.source ?? 'core'}:${item.id}`} pane={item} />
      ))}
    </>
  )
}
