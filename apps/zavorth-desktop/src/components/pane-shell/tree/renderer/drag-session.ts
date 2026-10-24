import type { PointerEvent as ReactPointerEvent } from 'react'

import { createDragGhost, type DragGhost } from '@/lib/drag-ghost'
import { ESCAPE_PRIORITY, pushEscapeLayer } from '@/lib/escape-layers'
import { guardGuestPointers } from '@/lib/guest-pointer-guard'
import { reorderCommitHaptic, reorderStepHaptic } from '@/lib/reorder'

import type { DropPosition } from '../model'
import { $dropHint, $treeDragging, type DropHint, mergeTreeZones, moveTreePanes, reorderTreePanes } from '../store'
import { clearTabSelection } from '../tab-selection'
import { type EngineZone, HighlightedZones, primaryZone, type ZoneRect } from '../zones-engine'

const DRAG_ACTIVATION_THRESHOLD_PX = 4
const ELLIPSE_CENTER_RADIUS = 0.62

export function snapshotZones(): EngineZone[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tree-group]')).map(el => {
    const rect = el.getBoundingClientRect()
    return {
      id: el.dataset.treeGroup!,
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
    }
  })
}

export function radialPosition(
  rect: { left: number; top: number; right: number; bottom: number },
  x: number,
  y: number,
  centerRadius = ELLIPSE_CENTER_RADIUS
): DropPosition {
  const normX = ((x - rect.left) / Math.max(1, rect.right - rect.left)) * 2 - 1
  const normY = ((y - rect.top) / Math.max(1, rect.bottom - rect.top)) * 2 - 1

  if (Math.hypot(normX, normY) < centerRadius) {
    return 'center'
  }

  return Math.abs(normX) >= Math.abs(normY)
    ? normX < 0
      ? 'left'
      : 'right'
    : normY < 0
      ? 'top'
      : 'bottom'
}

export function subZonePosition(zones: EngineZone[], groupId: string, x: number, y: number): DropPosition {
  const matched = zones.find(zone => zone.id === groupId)?.rect
  return matched ? radialPosition(matched, x, y) : 'center'
}

interface StripSlot {
  id: string
  mid: number
}

const computeStripSlots = (strip: HTMLElement): StripSlot[] =>
  Array.from(strip.querySelectorAll<HTMLElement>('[data-tree-tab]')).map(tab => {
    const rect = tab.getBoundingClientRect()
    return { id: tab.dataset.treeTab ?? '', mid: rect.left + rect.width / 2 }
  })

export function slotBefore(
  slots: StripSlot[],
  x: number,
  exclude: readonly string[] | string = ''
): { before: null | string } {
  const excludedIds = typeof exclude === 'string' ? [exclude] : exclude

  for (const slot of slots) {
    if (excludedIds.includes(slot.id)) {
      continue
    }

    if (x < slot.mid) {
      return { before: slot.id }
    }
  }

  return { before: null }
}

export interface StripSnapshot {
  groupId: string
  rect: ZoneRect
  slots: StripSlot[]
}

export function snapshotStrips(): StripSnapshot[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-zone-tabstrip]')).map(el => {
    const rect = el.getBoundingClientRect()
    return {
      groupId: el.dataset.zoneTabstrip!,
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      slots: computeStripSlots(el)
    }
  })
}

export const rectContains = (rect: ZoneRect, x: number, y: number, padding = 0): boolean =>
  x >= rect.left - padding &&
  x <= rect.right + padding &&
  y >= rect.top - padding &&
  y <= rect.bottom + padding

const areDropHintsEqual = (a: DropHint | null, b: DropHint | null): boolean =>
  a?.groupId === b?.groupId &&
  a?.pos === b?.pos &&
  a?.stack?.before === b?.stack?.before &&
  (a?.stack === undefined) === (b?.stack === undefined) &&
  (a?.groupIds?.length ?? 0) === (b?.groupIds?.length ?? 0) &&
  (a?.groupIds ?? []).every((id, idx) => b?.groupIds?.[idx] === id)

export interface DragSessionSpec {
  onEngage(x: number, y: number): void
  resolveMove(x: number, y: number, shift: boolean): DropHint | null
  onCommit(hint: DropHint | null): void
  onEnd?(): void
  onTap?(): void
  ghost?: { label: string }
}

function preventPostDragClickEvent(isCommitted: boolean): void {
  const interceptClick = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }

  window.addEventListener('click', interceptClick, { capture: true, once: true })

  const cancelInterception = () =>
    window.setTimeout(() => window.removeEventListener('click', interceptClick, true), 0)

  if (isCommitted) {
    cancelInterception()
  } else {
    window.addEventListener('pointerup', cancelInterception, { capture: true, once: true })
    window.addEventListener('pointercancel', cancelInterception, { capture: true, once: true })
  }
}

export function startDragSession(e: ReactPointerEvent<HTMLElement>, spec: DragSessionSpec) {
  if (e.button !== 0) {
    return
  }

  const dragSourceElement = e.currentTarget
  const { pointerId } = e
  const startX = e.clientX
  const startY = e.clientY
  const previousBodyCursor = document.body.style.cursor
  const previousBodySelect = document.body.style.userSelect

  let isEngaged = false
  let unmountEscapeLayer: (() => void) | null = null
  let unguardGuests: (() => void) | null = null
  let activeGhostInstance: DragGhost | null = null
  let activeCursorState: string | null = null
  let queuedMovePoint: { x: number; y: number; shift: boolean } | null = null
  let animationFrameHandle = 0

  const applyBodyCursor = (value: string) => {
    if (activeCursorState !== value) {
      activeCursorState = value
      document.body.style.cursor = value
    }
  }

  const broadcastDropHint = (nextHint: DropHint | null) => {
    if (!areDropHintsEqual($dropHint.get(), nextHint)) {
      if (nextHint?.stack !== undefined && $dropHint.get()?.stack?.before !== nextHint.stack.before) {
        reorderStepHaptic()
      }
      $dropHint.set(nextHint)
    }
  }

  const engageDragSession = (x: number, y: number) => {
    isEngaged = true

    try {
      dragSourceElement.setPointerCapture?.(pointerId)
    } catch {
      // Ignore synthetic pointer events
    }

    applyBodyCursor('grabbing')
    document.body.style.userSelect = 'none'
    unguardGuests = guardGuestPointers()
    unmountEscapeLayer = pushEscapeLayer(ESCAPE_PRIORITY.drag)

    if (spec.ghost) {
      activeGhostInstance = createDragGhost(spec.ghost.label)
    }

    spec.onEngage(x, y)
  }

  const processPointerCoordinates = (x: number, y: number, shift: boolean) => {
    if (!isEngaged) {
      if (Math.hypot(x - startX, y - startY) < DRAG_ACTIVATION_THRESHOLD_PX) {
        return
      }
      engageDragSession(x, y)
    }

    activeGhostInstance?.moveTo(x, y)
    const hint = spec.resolveMove(x, y, shift)

    applyBodyCursor(hint ? 'grabbing' : 'no-drop')
    broadcastDropHint(hint)
  }

  const flushQueuedMove = () => {
    animationFrameHandle = 0
    if (queuedMovePoint) {
      const { shift, x, y } = queuedMovePoint
      queuedMovePoint = null
      processPointerCoordinates(x, y, shift)
    }
  }

  const handlePointerMove = (ev: PointerEvent) => {
    queuedMovePoint = { shift: ev.shiftKey, x: ev.clientX, y: ev.clientY }
    if (!animationFrameHandle) {
      animationFrameHandle = requestAnimationFrame(flushQueuedMove)
    }
  }

  const terminateDragSession = (shouldCommit: boolean) => {
    if (animationFrameHandle) {
      cancelAnimationFrame(animationFrameHandle)
      animationFrameHandle = 0
    }

    if (shouldCommit) {
      flushQueuedMove()
    }

    document.body.style.cursor = previousBodyCursor
    document.body.style.userSelect = previousBodySelect
    activeGhostInstance?.destroy()
    activeGhostInstance = null
    unmountEscapeLayer?.()
    unmountEscapeLayer = null
    unguardGuests?.()
    unguardGuests = null

    try {
      dragSourceElement.releasePointerCapture?.(pointerId)
    } catch {
      // Pointer might already be released
    }

    window.removeEventListener('pointermove', handlePointerMove, true)
    window.removeEventListener('pointerup', handlePointerUp, true)
    window.removeEventListener('pointercancel', handlePointerCancel, true)
    window.removeEventListener('keydown', handleKeyDown, true)

    if (isEngaged) {
      preventPostDragClickEvent(shouldCommit)
      if (shouldCommit) {
        spec.onCommit($dropHint.get())
      }
    } else if (shouldCommit) {
      spec.onTap?.()
    }

    spec.onEnd?.()
    $dropHint.set(null)
    $treeDragging.set(null)
  }

  const handlePointerUp = () => terminateDragSession(true)
  const handlePointerCancel = () => terminateDragSession(false)

  const handleKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault()
      ev.stopPropagation()
      terminateDragSession(false)
    }
  }

  window.addEventListener('pointermove', handlePointerMove, true)
  window.addEventListener('pointerup', handlePointerUp, true)
  window.addEventListener('pointercancel', handlePointerCancel, true)
  window.addEventListener('keydown', handleKeyDown, true)
}

interface ReorderContext {
  groupId: string
  strip: HTMLElement
}

const TAB_TEAR_OFF_DISTANCE_THRESHOLD_PX = 18

export function startPaneDrag(
  paneId: string,
  event: ReactPointerEvent<HTMLElement>,
  onTap?: () => void,
  reorderContext?: ReorderContext,
  ghostLabelText?: string,
  multiTabSelection?: readonly string[]
) {
  if (event.button !== 0) {
    return
  }

  event.preventDefault()
  event.stopPropagation()

  const movingPaneBlock: readonly string[] =
    multiTabSelection && multiTabSelection.length > 1 ? multiTabSelection : [paneId]

  const highlightEngine = new HighlightedZones()
  let cachedZones: EngineZone[] = []
  let cachedStrips: StripSnapshot[] = []
  let activeSessionMode: 'reorder' | 'zone' | null = null
  let dimmedTabElements: HTMLElement[] = []

  const dimSourceTabs = () => {
    if (dimmedTabElements.length === 0 && reorderContext) {
      dimmedTabElements = movingPaneBlock
        .map(id => reorderContext.strip.querySelector<HTMLElement>(`[data-tree-tab="${CSS.escape(id)}"]`))
        .filter((el): el is HTMLElement => el !== null)
    }

    for (const el of dimmedTabElements) {
      el.style.setProperty('opacity', '0.45')
    }
  }

  const transitionToZoneMode = () => {
    activeSessionMode = 'zone'
    cachedZones = snapshotZones()
    cachedStrips = snapshotStrips()
    $treeDragging.set(paneId)
    dimSourceTabs()
  }

  let reorderSnapshotCache: { rect: ZoneRect; slots: StripSlot[] } | null = null

  const getReorderSnapshot = () => {
    if (!reorderSnapshotCache && reorderContext) {
      const rect = reorderContext.strip.getBoundingClientRect()
      reorderSnapshotCache = {
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        slots: computeStripSlots(reorderContext.strip)
      }
    }
    return reorderSnapshotCache!
  }

  const isPointerWithinReorderStrip = (x: number, y: number): boolean =>
    Boolean(reorderContext) && rectContains(getReorderSnapshot().rect, x, y, TAB_TEAR_OFF_DISTANCE_THRESHOLD_PX)

  startDragSession(event, {
    ghost: ghostLabelText ? { label: ghostLabelText } : undefined,
    onTap,

    onEngage(x, y) {
      if (reorderContext && isPointerWithinReorderStrip(x, y)) {
        activeSessionMode = 'reorder'
        dimSourceTabs()
      } else {
        transitionToZoneMode()
      }
    },

    resolveMove(x, y, shift) {
      if (activeSessionMode === 'reorder') {
        if (isPointerWithinReorderStrip(x, y)) {
          return {
            kind: 'group',
            groupId: reorderContext!.groupId,
            groupIds: [reorderContext!.groupId],
            pos: 'center',
            stack: slotBefore(getReorderSnapshot().slots, x, movingPaneBlock)
          }
        }
        transitionToZoneMode()
      }

      const matchedDirectStrip = !shift && cachedStrips.find(s => rectContains(s.rect, x, y))

      if (matchedDirectStrip) {
        return {
          kind: 'group',
          groupId: matchedDirectStrip.groupId,
          groupIds: [matchedDirectStrip.groupId],
          pos: 'center',
          stack: slotBefore(matchedDirectStrip.slots, x, movingPaneBlock)
        }
      }

      const currentPoint = { x, y }
      highlightEngine.update(cachedZones, currentPoint, shift)
      let resolvedGroupIds = [...highlightEngine.zones()]

      if (!shift && resolvedGroupIds.length > 1) {
        const singleSelected = primaryZone(cachedZones, resolvedGroupIds, currentPoint)
        resolvedGroupIds = singleSelected ? [singleSelected] : []
      }

      const activeTargetGroupId =
        resolvedGroupIds.length > 0 ? (primaryZone(cachedZones, resolvedGroupIds, currentPoint) ?? undefined) : undefined

      const targetStrip =
        resolvedGroupIds.length === 1 && activeTargetGroupId
          ? cachedStrips.find(s => s.groupId === activeTargetGroupId && rectContains(s.rect, x, y))
          : null

      const stripStackSlot = targetStrip ? slotBefore(targetStrip.slots, x, movingPaneBlock) : undefined

      const dropPlacement: DropPosition = stripStackSlot
        ? 'center'
        : resolvedGroupIds.length === 1 && activeTargetGroupId
          ? subZonePosition(cachedZones, activeTargetGroupId, x, y)
          : 'center'

      return resolvedGroupIds.length > 0
        ? {
            kind: 'group',
            groupId: activeTargetGroupId,
            groupIds: resolvedGroupIds,
            pos: dropPlacement,
            stack: stripStackSlot
          }
        : null
    },

    onCommit(hint) {
      const clearActiveSelection = () => {
        if (movingPaneBlock.length > 1) {
          clearTabSelection()
        }
      }

      if (activeSessionMode === 'reorder' && reorderContext && hint?.stack !== undefined) {
        const remainingPanes = Array.from(reorderContext.strip.querySelectorAll<HTMLElement>('[data-tree-tab]'))
          .map(el => el.dataset.treeTab)
          .filter((id): id is string => Boolean(id) && !movingPaneBlock.includes(id!))

        const targetIndex = hint.stack.before ? remainingPanes.indexOf(hint.stack.before) : remainingPanes.length

        if (targetIndex >= 0) {
          reorderTreePanes(reorderContext.groupId, movingPaneBlock, targetIndex)
          reorderCommitHaptic()
          clearActiveSelection()
        }
      }

      if (activeSessionMode === 'zone') {
        const targetGroupIds = hint?.groupIds ?? []

        if (targetGroupIds.length > 1) {
          mergeTreeZones([...targetGroupIds], movingPaneBlock, hint?.groupId ?? null)
          clearActiveSelection()
        } else if (hint?.groupId) {
          moveTreePanes(
            movingPaneBlock,
            { groupId: hint.groupId, pos: hint.pos ?? 'center', before: hint.stack?.before },
            paneId
          )
          clearActiveSelection()
        }
      }
    },

    onEnd() {
      for (const el of dimmedTabElements) {
        el.style.removeProperty('opacity')
      }
      highlightEngine.reset()
    }
  })
}
