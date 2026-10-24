import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { $chatOnboardingSolo } from '@/components/onboarding-chat/assembly'
import { PaneTab, PaneTabLabel, PaneTabStrip } from '@/components/ui/pane-tab'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { useContributions } from '@/contrib/react/use-contributions'
import type { Contribution } from '@/contrib/types'
import { ESCAPE_PRIORITY, isTopEscapeLayer, pushEscapeLayer } from '@/lib/escape-layers'
import { cn } from '@/lib/utils'

import { PANE_TOGGLE_REVEAL_EVENT } from '../..'
import { allPaneIds, findGroupOfPane } from '../model'
import { $hiddenTreePanes, $layoutTree, $narrowViewport } from '../store'

import { paneChrome } from './track-model'

export function NarrowOverlays() {
  const isNarrow = useStore($narrowViewport)
  const isOnboardingSolo = useStore($chatOnboardingSolo)
  const currentTree = useStore($layoutTree)
  const allPanes = useContributions('panes')
  const hiddenPanesSet = useStore($hiddenTreePanes)
  const [activeReveal, setActiveReveal] = useState<{ id: string; pinned: boolean } | null>(null)

  const isOverlayOpen = activeReveal !== null
  useEffect(
    () => (isOverlayOpen ? pushEscapeLayer(ESCAPE_PRIORITY.narrowOverlay) : undefined),
    [isOverlayOpen]
  )

  const panesInActiveTree = useMemo(
    () => new Set(currentTree ? allPaneIds(currentTree) : []),
    [currentTree]
  )

  const collapsiblePanes = useMemo(
    () =>
      isOnboardingSolo
        ? []
        : allPanes.filter(
            p =>
              paneChrome(p).collapsible &&
              panesInActiveTree.has(p.id) &&
              !hiddenPanesSet.has(p.id)
          ),
    [isOnboardingSolo, allPanes, panesInActiveTree, hiddenPanesSet]
  )

  const collapsiblesReference = useRef(collapsiblePanes)
  collapsiblesReference.current = collapsiblePanes

  useEffect(() => {
    if (!isNarrow || isOnboardingSolo) {
      setActiveReveal(null)
      return
    }

    const handleToggleEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{
        id?: string
        mode?: 'close' | 'open' | 'toggle'
      }>
      const targetPaneId = customEvent.detail?.id

      if (!targetPaneId) {
        return
      }

      const matchedPane = collapsiblesReference.current.find(
        p => p.id === targetPaneId || paneChrome(p).revealAliases?.includes(targetPaneId)
      )

      if (!matchedPane) {
        return
      }

      const operationMode = customEvent.detail?.mode ?? 'toggle'
      setActiveReveal(current => {
        if (operationMode === 'open') {
          return { id: matchedPane.id, pinned: true }
        }

        if (operationMode === 'close') {
          return current?.id === matchedPane.id ? null : current
        }

        return current?.id === matchedPane.id && current.pinned
          ? null
          : { id: matchedPane.id, pinned: true }
      })
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        !isTopEscapeLayer(ESCAPE_PRIORITY.narrowOverlay)
      ) {
        return
      }

      event.preventDefault()
      setActiveReveal(null)
    }

    window.addEventListener(PANE_TOGGLE_REVEAL_EVENT, handleToggleEvent)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener(PANE_TOGGLE_REVEAL_EVENT, handleToggleEvent)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isNarrow, isOnboardingSolo])

  if (!isNarrow || isOnboardingSolo || collapsiblePanes.length === 0) {
    return null
  }

  const resolveSideOfPane = (c: Contribution): 'left' | 'right' =>
    paneChrome(c).placement === 'left' ? 'left' : 'right'

  const revealedPane = activeReveal
    ? collapsiblePanes.find(p => p.id === activeReveal.id)
    : undefined
  const distinctSides = Array.from(new Set(collapsiblePanes.map(resolveSideOfPane)))

  const groupedZonePanes = (() => {
    if (!revealedPane || !currentTree) {
      return [revealedPane].filter((p): p is Contribution => Boolean(p))
    }

    const containingGroup = findGroupOfPane(currentTree, revealedPane.id)
    const siblingPanes = containingGroup
      ? containingGroup.panes.map(id => collapsiblePanes.find(p => p.id === id))
      : []
    const visibleSiblings = siblingPanes.filter((p): p is Contribution => Boolean(p))

    return visibleSiblings.length > 0 ? visibleSiblings : [revealedPane]
  })()

  return (
    <>
      {distinctSides.map(side => (
        <div
          className={cn('absolute inset-y-0 z-30 w-1.5', side === 'left' ? 'left-0' : 'right-0')}
          key={side}
          onMouseEnter={() => {
            const firstPaneOnSide = collapsiblePanes.find(p => resolveSideOfPane(p) === side)
            if (firstPaneOnSide) {
              setActiveReveal(curr => (curr?.pinned ? curr : { id: firstPaneOnSide.id, pinned: false }))
            }
          }}
        />
      ))}

      {revealedPane && (
        <div
          className={cn(
            'absolute inset-y-0 z-40 flex flex-col overflow-hidden bg-(--ui-sidebar-surface-background) shadow-2xl',
            resolveSideOfPane(revealedPane) === 'left'
              ? 'left-0 border-r border-(--ui-stroke-secondary)'
              : 'right-0 border-l border-(--ui-stroke-secondary)'
          )}
          data-glass-opaque=""
          onMouseLeave={() => setActiveReveal(curr => (curr?.pinned ? curr : null))}
          style={{
            width: `min(${(revealedPane.data as { width?: string } | undefined)?.width ?? '18rem'}, 85vw)`
          }}
        >
          {groupedZonePanes.length > 1 && (
            <PaneTabStrip>
              {groupedZonePanes.map(pane => (
                <PaneTab
                  active={pane.id === revealedPane.id}
                  aria-selected={pane.id === revealedPane.id}
                  data-narrow-overlay-tab={pane.id}
                  key={pane.id}
                  onPointerDown={event => {
                    if (event.button === 0) {
                      event.preventDefault()
                      setActiveReveal(curr => ({ id: pane.id, pinned: curr?.pinned ?? false }))
                    }
                  }}
                >
                  <PaneTabLabel>{pane.title ?? pane.id}</PaneTabLabel>
                </PaneTab>
              ))}
            </PaneTabStrip>
          )}
          <ContribBoundary id={revealedPane.id}>
            {revealedPane.render && <ContribRender render={revealedPane.render} />}
          </ContribBoundary>
        </div>
      )}
    </>
  )
}
