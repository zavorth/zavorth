import { useStore } from '@nanostores/react'
import { type PointerEvent as ReactPointerEvent, useCallback, useMemo, useRef, useSyncExternalStore } from 'react'

import { beginSashDrag, endSashDrag } from '@/components/pane-shell/geometry'
import { useContributions } from '@/contrib/react/use-contributions'
import { guardGuestPointers } from '@/lib/guest-pointer-guard'
import { rafCoalesce } from '@/lib/raf-coalesce'
import { cn } from '@/lib/utils'
import { $paneStates, type PaneStateSnapshot, setPaneHeightOverride, setPaneWidthOverride } from '@/store/panes'

import { $layoutEditMode } from '../../edit-mode'
import type { LayoutNode, SplitNode } from '../model'
import { allPaneIds } from '../model'
import {
  $collapsedTreeSides,
  $hiddenTreePanes,
  $narrowViewport,
  isCollapsePane,
  paneRootSide,
  persistTree,
  presetSplitWeights,
  setTreeGroupMinimized,
  setTreeSplitWeights
} from '../store'

import {
  allFixedAbsorberIndex,
  COLLAPSED_ZONE_PX,
  computedPx,
  cssMax,
  edgeFixedZone,
  fixedTrackSize,
  MIN_PANE_PX,
  MINIMIZED_TRACK,
  paneChrome,
  type PaneSizing,
  resolveCssPx,
  shownPaneIds,
  subtreeGone,
  type TrackContext
} from './track-model'
import { TreeNode } from './tree-node'

function resolveSingleSubtreeGroupId(node: LayoutNode): null | string {
  if (node.type === 'group') {
    return node.id
  }

  const distinctIds = new Set(node.children.map(resolveSingleSubtreeGroupId))
  return distinctIds.size === 1 ? Array.from(distinctIds)[0] : null
}

function useSubtreeOverrides(paneIds: readonly string[]): TrackContext['overrides'] {
  const compositeKey = paneIds.join(',')
  const cacheRef = useRef<{ sig: string; value: Record<string, PaneStateSnapshot> }>({
    sig: '\0',
    value: {}
  })

  const getSubtreeSnapshot = useCallback(() => {
    const fullStateMap = $paneStates.get()
    const currentSig = paneIds
      .map(id => `${id}:${fullStateMap[id]?.widthOverride ?? ''}:${fullStateMap[id]?.heightOverride ?? ''}`)
      .join('|')

    if (cacheRef.current.sig !== currentSig) {
      cacheRef.current = {
        sig: currentSig,
        value: Object.fromEntries(paneIds.flatMap(id => (fullStateMap[id] ? [[id, fullStateMap[id]]] : [])))
      }
    }

    return cacheRef.current.value
  }, [compositeKey, paneIds])

  return useSyncExternalStore(cb => $paneStates.listen(cb), getSubtreeSnapshot, getSubtreeSnapshot)
}

export function TreeSplit({
  node,
  root,
  rootRow,
  topEdge = false,
  leftEdge = false,
  rightEdge = false
}: {
  node: SplitNode
  root?: boolean
  rootRow?: boolean
  topEdge?: boolean
  leftEdge?: boolean
  rightEdge?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const availablePanes = useContributions('panes')
  const hiddenPanesSet = useStore($hiddenTreePanes)
  const isNarrowScreen = useStore($narrowViewport)
  const subtreePaneOverrides = useSubtreeOverrides(useMemo(() => allPaneIds(node), [node]))
  const isEditModeActive = useStore($layoutEditMode)
  const collapsedSidesSet = useStore($collapsedTreeSides)

  const isHorizontalSplit = node.orientation === 'row'
  const splitAxis = node.orientation

  const findPaneContribution = (id: string) => availablePanes.find(p => p.id === id)

  const isChildRowRoot = (child: LayoutNode): boolean => {
    if (!root || isHorizontalSplit) {
      return false
    }

    if (child.type !== 'split' || child.orientation !== 'row') {
      return false
    }

    return allPaneIds(child).some(id => paneChrome(findPaneContribution(id)).placement === 'main')
  }

  const isPaneUnavailable = (id: string): boolean => {
    const contribution = findPaneContribution(id)
    if (!contribution) {
      return true
    }
    if (!isEditModeActive && hiddenPanesSet.has(id)) {
      return true
    }
    return Boolean(isNarrowScreen && paneChrome(contribution).collapsible)
  }

  const trackContext: TrackContext = {
    paneFor: findPaneContribution,
    paneGone: isPaneUnavailable,
    overrides: subtreePaneOverrides
  }

  const isGroupEmptyZone = (child: LayoutNode): boolean =>
    child.type === 'group' && child.panes.length === 0

  const isChildCollapsed = (child: LayoutNode): boolean =>
    subtreeGone(child, trackContext) || (isGroupEmptyZone(child) && !isEditModeActive)

  const resolveChildSizing = (child: LayoutNode, trackCss: string | null): PaneSizing | null => {
    if (child.type !== 'group' || child.panes.length === 0) {
      return null
    }

    const visibleIds = shownPaneIds(child, trackContext)
    if (visibleIds.length <= 1) {
      return (findPaneContribution(visibleIds[0])?.data as PaneSizing | undefined) ?? null
    }

    const allSizings = visibleIds.map(id => (findPaneContribution(id)?.data ?? {}) as PaneSizing)
    const computeCap = (accessor: (s: PaneSizing) => string | undefined) =>
      trackCss !== null && allSizings.every(accessor) ? cssMax(allSizings.map(accessor)) : undefined

    return {
      minWidth: cssMax(allSizings.map(s => s.minWidth)),
      maxWidth: computeCap(s => s.maxWidth),
      minHeight: cssMax(allSizings.map(s => s.minHeight)),
      maxHeight: computeCap(s => s.maxHeight)
    }
  }

  const handleStartSashDrag = useCallback(
    (firstIndex: number, secondIndex: number, event: ReactPointerEvent<HTMLDivElement>) => {
      const containerEl = containerRef.current
      if (!containerEl || event.button !== 0) {
        return
      }

      event.preventDefault()

      const sashElement = event.currentTarget
      const { pointerId } = event
      const containerRect = containerEl.getBoundingClientRect()
      const totalDimensionPx = isHorizontalSplit ? containerRect.width : containerRect.height
      const sumOfWeights = node.weights.reduce((acc, w) => acc + w, 0) || 1
      const pixelsPerFlexUnit = totalDimensionPx / sumOfWeights
      const startCoord = isHorizontalSplit ? event.clientX : event.clientY
      const initialBodyCursor = document.body.style.cursor
      const initialBodySelect = document.body.style.userSelect

      const measureElementDimension = (el: HTMLElement): number => {
        const bounds = el.getBoundingClientRect()
        return isHorizontalSplit ? bounds.width : bounds.height
      }

      const inspectResizeBoundary = (child: LayoutNode, wrapper: HTMLElement, edge: 'start' | 'end') => {
        const isFixedTrack = fixedTrackSize(child, splitAxis, trackContext) !== null
        const fixedZoneNode = isFixedTrack ? edgeFixedZone(child, edge, splitAxis, trackContext) : null
        const zoneElement = fixedZoneNode
          ? containerEl.querySelector<HTMLElement>(`[data-tree-group="${fixedZoneNode.id}"]`)
          : null
        const targetElement = zoneElement?.parentElement ?? wrapper
        const computedStyle = window.getComputedStyle(targetElement)

        const childPanes = allPaneIds(child)
        const isToolPanelZone = childPanes.length > 0 && childPanes.every(isCollapsePane)
        const minimumFloor = isToolPanelZone ? COLLAPSED_ZONE_PX : MIN_PANE_PX

        return {
          paneIds: fixedZoneNode ? shownPaneIds(fixedZoneNode, trackContext) : [],
          fixed: Boolean(fixedZoneNode),
          size: measureElementDimension(zoneElement ?? wrapper),
          min: isToolPanelZone
            ? minimumFloor
            : Math.max(minimumFloor, computedPx(isHorizontalSplit ? computedStyle.minWidth : computedStyle.minHeight, 0)),
          max: computedPx(isHorizontalSplit ? computedStyle.maxWidth : computedStyle.maxHeight, Number.POSITIVE_INFINITY),
          collapseId: isToolPanelZone ? (fixedZoneNode?.id ?? resolveSingleSubtreeGroupId(child)) : null,
          floor: minimumFloor
        }
      }

      const firstChildEl = containerEl.children[firstIndex] as HTMLElement | undefined
      const secondChildEl = containerEl.children[secondIndex] as HTMLElement | undefined

      if (!firstChildEl || !secondChildEl) {
        return
      }

      const trackDefinitions = node.children.map((child, idx) => {
        const el = containerEl.children[idx] as HTMLElement | undefined
        if (!el) {
          return null
        }

        const boundary = inspectResizeBoundary(child, el, idx <= firstIndex ? 'end' : 'start')
        return {
          ...boundary,
          element: el,
          index: idx,
          initial: boundary.fixed ? boundary.size : measureElementDimension(el),
          minimized: child.type === 'group' && Boolean(child.minimized),
          visible: !isChildCollapsed(child)
        }
      })

      if (trackDefinitions.some(t => !t)) {
        return
      }

      const activeTracks = trackDefinitions as Array<NonNullable<(typeof trackDefinitions)[number]>>
      const applySizeOverride = isHorizontalSplit ? setPaneWidthOverride : setPaneHeightOverride

      const calculateResizePlan = (shiftAmount: number, enableCascade: boolean) => {
        const directionSign = shiftAmount >= 0 ? 1 : -1
        const targetTrackIndex = directionSign > 0 ? firstIndex : secondIndex
        const partnerTrackIndex = directionSign > 0 ? secondIndex : firstIndex
        const targetTrack = activeTracks[targetTrackIndex]
        const nextSizes = activeTracks.map(t => t.initial)

        let remainingDelta = Math.min(Math.abs(shiftAmount), Math.max(0, targetTrack.max - targetTrack.initial))
        let transferredPixels = 0
        let isCascadeTriggered = false
        const canCascadeAcrossSeams = enableCascade && !targetTrack.collapseId

        for (
          let donorIdx = partnerTrackIndex;
          donorIdx >= 0 && donorIdx < activeTracks.length;
          donorIdx += directionSign
        ) {
          const donorTrack = activeTracks[donorIdx]

          if (!donorTrack.visible) {
            continue
          }

          if (donorTrack.collapseId && donorIdx !== partnerTrackIndex) {
            break
          }

          const availableReduction = Math.min(remainingDelta, Math.max(0, donorTrack.initial - donorTrack.min))
          nextSizes[donorIdx] -= availableReduction
          transferredPixels += availableReduction
          remainingDelta -= availableReduction

          if (availableReduction > 0 && donorIdx !== partnerTrackIndex) {
            isCascadeTriggered = true
          }

          if (remainingDelta === 0 || !canCascadeAcrossSeams) {
            break
          }
        }

        nextSizes[targetTrackIndex] += transferredPixels

        return {
          cascaded: isCascadeTriggered,
          moved: Math.sign(shiftAmount) * transferredPixels,
          sizes: nextSizes
        }
      }

      const commitResizePlan = (plan: ReturnType<typeof calculateResizePlan>) => {
        const updatedWeights = [...node.weights]
        let didWeightsChange = false

        activeTracks.forEach((track, idx) => {
          if (!track.visible || track.minimized) {
            return
          }

          const roundedPixels = Math.round(plan.sizes[idx])

          if (track.fixed) {
            if (roundedPixels !== Math.round(track.initial)) {
              track.paneIds.forEach(id => applySizeOverride(id, roundedPixels))
            }
          } else {
            updatedWeights[idx] = Math.max(0.01, plan.sizes[idx] / pixelsPerFlexUnit)
            didWeightsChange = true
          }
        })

        if (didWeightsChange) {
          setTreeSplitWeights(node.id, updatedWeights)
        }
      }

      const preservedStyleStrings = activeTracks.map(t => t.element.getAttribute('style'))

      const revertDomStyles = () => {
        activeTracks.forEach((track, idx) => {
          const originalStyle = preservedStyleStrings[idx]
          if (originalStyle === null) {
            track.element.removeAttribute('style')
          } else {
            track.element.setAttribute('style', originalStyle)
          }
        })
      }

      const applyLiveStylePreview = (plan: ReturnType<typeof calculateResizePlan>) => {
        activeTracks.forEach((track, idx) => {
          if (!track.visible || track.minimized) {
            return
          }

          const pixelDimension = plan.sizes[idx]

          if (track.fixed) {
            track.element.style.flexBasis = `${pixelDimension}px`
          } else {
            track.element.style.flex = `0 1 ${pixelDimension}px`
          }
        })
      }

      try {
        sashElement.setPointerCapture?.(pointerId)
      } catch {
        // Synthetic events
      }

      document.body.style.cursor = isHorizontalSplit ? 'col-resize' : 'row-resize'
      document.body.style.userSelect = 'none'
      const unguardGuests = guardGuestPointers()
      beginSashDrag()

      const scheduleCoalescedPreview = rafCoalesce(applyLiveStylePreview)
      let establishedCascadeDirection: -1 | 1 | null = null
      let latestPlanResult: null | ReturnType<typeof calculateResizePlan> = null
      let isSessionConcluded = false

      const onPointerMove = (ev: PointerEvent) => {
        const rawDelta = (isHorizontalSplit ? ev.clientX : ev.clientY) - startCoord
        const moveSign = Math.sign(rawDelta) as -1 | 0 | 1

        const allowCascade = establishedCascadeDirection === null || moveSign === establishedCascadeDirection
        latestPlanResult = calculateResizePlan(rawDelta, allowCascade)

        if (establishedCascadeDirection === null && moveSign !== 0 && latestPlanResult.cascaded) {
          establishedCascadeDirection = moveSign
        }

        scheduleCoalescedPreview.push(latestPlanResult)
      }

      const cleanupDragSession = () => {
        if (isSessionConcluded) {
          return
        }

        isSessionConcluded = true
        scheduleCoalescedPreview.finish()
        revertDomStyles()

        if (latestPlanResult && latestPlanResult.moved !== 0) {
          const collapsedTrackId = activeTracks.find(
            (t, idx) => t.collapseId && t.initial > t.floor && latestPlanResult!.sizes[idx] <= t.floor
          )?.collapseId

          if (collapsedTrackId) {
            setTreeGroupMinimized(collapsedTrackId, true)
          } else {
            commitResizePlan(latestPlanResult)
          }
        }

        endSashDrag()
        unguardGuests()
        document.body.style.cursor = initialBodyCursor
        document.body.style.userSelect = initialBodySelect

        try {
          sashElement.releasePointerCapture?.(pointerId)
        } catch {
          // Ignore release errors
        }

        window.removeEventListener('pointermove', onPointerMove, true)
        window.removeEventListener('pointerup', cleanupDragSession, true)
        window.removeEventListener('pointercancel', cleanupDragSession, true)
        window.removeEventListener('blur', cleanupDragSession)
        sashElement.removeEventListener('lostpointercapture', cleanupDragSession)
        persistTree()
      }

      window.addEventListener('pointermove', onPointerMove, true)
      window.addEventListener('pointerup', cleanupDragSession, true)
      window.addEventListener('pointercancel', cleanupDragSession, true)
      window.addEventListener('blur', cleanupDragSession)
      sashElement.addEventListener('lostpointercapture', cleanupDragSession)
    },
    [splitAxis, isEditModeActive, isHorizontalSplit, node.children, node.id, node.weights, hiddenPanesSet, isNarrowScreen, subtreePaneOverrides, availablePanes]
  )

  const handleResetBoundaryDoubleClick = useCallback(
    (firstIdx: number, secondIdx: number) => {
      const containerEl = containerRef.current
      if (!containerEl) {
        return
      }

      const applySizeOverride = isHorizontalSplit ? setPaneWidthOverride : setPaneHeightOverride

      for (const [childNode, edgeSide] of [
        [node.children[firstIdx], 'end'],
        [node.children[secondIdx], 'start']
      ] as const) {
        const edgeZone = edgeFixedZone(childNode, edgeSide, splitAxis, trackContext)
        for (const paneId of edgeZone ? shownPaneIds(edgeZone, trackContext) : []) {
          applySizeOverride(paneId, undefined)
        }
      }

      const presetWeights = presetSplitWeights(node.id, node.weights.length)
      const targetWeights = presetWeights ?? [...node.weights]

      const bounds = containerEl.getBoundingClientRect()
      const totalPixels = isHorizontalSplit ? bounds.width : bounds.height
      let isWeightPinned = false

      for (const idx of [firstIdx, secondIdx]) {
        const currentChild = node.children[idx]

        if (currentChild.type !== 'group' || fixedTrackSize(currentChild, splitAxis, trackContext) !== null) {
          continue
        }

        let maxDeclaredPixel: number | null = null

        for (const paneId of shownPaneIds(currentChild, trackContext)) {
          const sizingData = (findPaneContribution(paneId)?.data ?? {}) as PaneSizing
          const declaredCss = isHorizontalSplit ? sizingData.width : sizingData.height
          const resolvedPx = declaredCss ? resolveCssPx(containerEl, declaredCss, isHorizontalSplit) : null

          if (resolvedPx !== null) {
            maxDeclaredPixel = Math.max(maxDeclaredPixel ?? 0, resolvedPx)
          }
        }

        if (maxDeclaredPixel === null || maxDeclaredPixel <= 0 || maxDeclaredPixel >= totalPixels) {
          continue
        }

        const sumOfOtherWeights = targetWeights.reduce((acc, weightVal, j) => (j === idx ? acc : acc + weightVal), 0)

        if (sumOfOtherWeights > 0) {
          targetWeights[idx] = (maxDeclaredPixel * sumOfOtherWeights) / (totalPixels - maxDeclaredPixel)
          isWeightPinned = true
        }
      }

      setTreeSplitWeights(node.id, !presetWeights && !isWeightPinned ? targetWeights.map(() => 1) : targetWeights)
    },
    [splitAxis, isEditModeActive, isHorizontalSplit, node.children, node.id, node.weights, hiddenPanesSet, isNarrowScreen, subtreePaneOverrides, availablePanes]
  )

  const isChildGroupMinimized = (child: LayoutNode): boolean =>
    child.type === 'group' && Boolean(child.minimized)

  const isSemanticSideActive =
    rootRow && isHorizontalSplit && collapsedSidesSet.size > 0 && !isEditModeActive

  const isSideColumnHidden = (idx: number): boolean => {
    if (!isSemanticSideActive) {
      return false
    }
    const side = paneRootSide(allPaneIds(node.children[idx])[0])
    return side !== null && collapsedSidesSet.has(side)
  }

  const tracksLayout = node.children.map((child, idx) => {
    const minimized = isChildGroupMinimized(child)
    const collapsed = isChildCollapsed(child) || isSideColumnHidden(idx)
    const trackSize = minimized || collapsed ? null : fixedTrackSize(child, splitAxis, trackContext)
    const sizing = minimized || collapsed ? null : resolveChildSizing(child, trackSize)
    const isNarrowDismissed = isNarrowScreen && collapsed && allPaneIds(child).some(id => !hiddenPanesSet.has(id))

    return { child, collapsed, minimized, isNarrowDismissed, sizing, trackSize }
  })

  const growableIndices = tracksLayout
    .map((_, i) => i)
    .filter(i => !tracksLayout[i].collapsed && !tracksLayout[i].minimized)

  const areAllGrowableTracksFixed =
    growableIndices.length > 0 && growableIndices.every(i => tracksLayout[i].trackSize !== null)

  const slackAbsorberIndex = areAllGrowableTracksFixed
    ? allFixedAbsorberIndex(growableIndices, i =>
        isHorizontalSplit ? tracksLayout[i].sizing?.maxWidth : tracksLayout[i].sizing?.maxHeight
      )
    : -1

  const sumOfFlexWeights = growableIndices.reduce(
    (acc, idx) => acc + (tracksLayout[idx].trackSize === null ? node.weights[idx] : 0),
    0
  )

  const computeFlexGrowValue = (idx: number): number =>
    node.weights[idx] / (sumOfFlexWeights || 1)

  const findNearestVisibleSiblingIndex = (idx: number): number => {
    for (let j = idx - 1; j >= 0; j--) {
      if (!tracksLayout[j].collapsed) {
        return j
      }
    }
    return -1
  }

  const visibleTrackOrder = tracksLayout.map((t, j) => (t.collapsed ? -1 : j)).filter(j => j >= 0)

  const determineRailSide = (idx: number): 'left' | 'right' => {
    const visibleIndex = visibleTrackOrder.indexOf(idx)
    return visibleIndex >= 0 && (visibleIndex + 0.5) / visibleTrackOrder.length > 0.5 ? 'right' : 'left'
  }

  return (
    <div
      className={cn('flex min-h-0 min-w-0 flex-1', isHorizontalSplit ? 'flex-row' : 'flex-col')}
      data-tree-split={node.id}
      ref={containerRef}
    >
      {tracksLayout.map(({ child, collapsed, minimized, isNarrowDismissed, sizing, trackSize }, i) => {
        const partnerIndex = collapsed ? -1 : findNearestVisibleSiblingIndex(i)
        const isAbsorbingSlack = i === slackAbsorberIndex

        return (
          <div
            className="relative flex min-h-0 min-w-0"
            key={child.id}
            style={
              collapsed
                ? { display: 'none' }
                : minimized
                  ? { flex: `0 0 ${isHorizontalSplit ? MINIMIZED_TRACK : 'auto'}` }
                  : {
                      flex: trackSize
                        ? `${isAbsorbingSlack ? 1 : 0} 1 ${trackSize}`
                        : `${computeFlexGrowValue(i)} ${computeFlexGrowValue(i)} 0px`,
                      minWidth: (isHorizontalSplit && sizing?.minWidth) || 0,
                      maxWidth: isHorizontalSplit && !isAbsorbingSlack ? sizing?.maxWidth : undefined,
                      minHeight: (!isHorizontalSplit && sizing?.minHeight) || 0,
                      maxHeight: isHorizontalSplit || isAbsorbingSlack ? undefined : sizing?.maxHeight
                    }
            }
          >
            {partnerIndex >= 0 && (
              <Sash
                disabled={minimized || tracksLayout[partnerIndex].minimized}
                horizontal={isHorizontalSplit}
                onDoubleClick={() => handleResetBoundaryDoubleClick(partnerIndex, i)}
                onPointerDown={e => handleStartSashDrag(partnerIndex, i, e)}
              />
            )}
            {!isNarrowDismissed && (
              <TreeNode
                leftEdge={leftEdge && (!isHorizontalSplit || i === visibleTrackOrder[0])}
                node={child}
                parentAxis={splitAxis}
                railSide={isHorizontalSplit ? determineRailSide(i) : undefined}
                rightEdge={rightEdge && (!isHorizontalSplit || i === visibleTrackOrder[visibleTrackOrder.length - 1])}
                rootRow={rootRow || isChildRowRoot(child)}
                topEdge={topEdge && (isHorizontalSplit || i === visibleTrackOrder[0])}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

function Sash({
  disabled,
  horizontal,
  onDoubleClick,
  onPointerDown
}: {
  disabled?: boolean
  horizontal: boolean
  onDoubleClick?: () => void
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      className={cn(
        'group absolute z-20 [-webkit-app-region:no-drag]',
        horizontal ? 'inset-y-0 left-0 w-[8px] -translate-x-[1px]' : 'inset-x-0 top-0 h-[8px] -translate-y-[1px]',
        disabled ? 'pointer-events-none' : horizontal ? 'cursor-col-resize' : 'cursor-row-resize'
      )}
      onDoubleClick={disabled ? undefined : onDoubleClick}
      onPointerDown={disabled ? undefined : onPointerDown}
      role="separator"
    >
      <span
        className={cn(
          'absolute bg-(--ui-stroke-secondary) opacity-10 transition-opacity duration-100 group-hover:opacity-100',
          horizontal ? 'inset-y-0 left-[1px] w-px -translate-x-1/2' : 'inset-x-0 top-[1px] h-px -translate-y-1/2'
        )}
      />
      {!disabled && (
        <span
          className={cn(
            'absolute bg-(--ui-sash-hover-border) opacity-0 transition-opacity duration-100 group-hover:opacity-100',
            horizontal
              ? 'inset-y-0 left-[1px] w-(--vscode-sash-hover-size,0.25rem) -translate-x-1/2'
              : 'inset-x-0 top-[1px] h-(--vscode-sash-hover-size,0.25rem) -translate-y-1/2'
          )}
        />
      )}
    </div>
  )
}
