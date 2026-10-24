import type * as React from 'react'

import type { MenuKit } from '@/components/ui/actions-menu'
import type { Contribution } from '@/contrib/types'

import type { GroupNode, LayoutNode } from '../model'
import { allPaneIds } from '../model'

import type { FloatingAnchor } from './floating-rect'

export const MIN_PANE_PX = 80
export const COLLAPSED_ZONE_PX = 28

export interface PaneSizing {
  width?: string
  height?: string
  minWidth?: string
  maxWidth?: string
  minHeight?: string
  maxHeight?: string
}

interface PaneChrome extends PaneSizing {
  collapsible?: boolean
  defaultCollapsed?: boolean
  revealAliases?: string[]
  placement?: string
  anchor?: FloatingAnchor
  lifecycleKeepAlive?: boolean
  uncloseable?: boolean
  hideOnly?: boolean
  tabWrap?: (tab: React.ReactElement) => React.ReactNode
  tabMenuPrefix?: (kit: MenuKit) => React.ReactNode
  tabDrag?: (event: React.PointerEvent<HTMLElement>, onTap: () => void) => boolean
  headerVeto?: boolean
  tabLead?: () => React.ReactNode
  newTab?: () => void
  tabTitle?: () => React.ReactNode
}

export const paneChrome = (c: Contribution | undefined): PaneChrome =>
  ((c?.data ?? {}) as PaneChrome)

export function computedPx(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function resolveCssPx(
  container: HTMLElement,
  css: number | string,
  horizontal: boolean
): number | null {
  if (typeof css === 'number') {
    return css
  }

  const measurementProbe = document.createElement('div')
  measurementProbe.style.position = 'absolute'
  measurementProbe.style.visibility = 'hidden'
  measurementProbe.style.pointerEvents = 'none'

  if (horizontal) {
    measurementProbe.style.width = css
  } else {
    measurementProbe.style.height = css
  }

  container.appendChild(measurementProbe)
  const rect = measurementProbe.getBoundingClientRect()
  measurementProbe.remove()
  const resolvedPixels = horizontal ? rect.width : rect.height

  return Number.isFinite(resolvedPixels) && resolvedPixels > 0 ? resolvedPixels : null
}

export interface TrackContext {
  paneFor: (id: string) => Contribution | undefined
  paneGone: (id: string) => boolean
  overrides: Record<string, { widthOverride?: number; heightOverride?: number }>
}

export const shownPaneIds = (group: GroupNode, ctx: TrackContext): string[] =>
  group.panes.filter(id => !ctx.paneGone(id))

export const cssMax = (values: (string | null | undefined)[]): string | undefined => {
  const distinctDefined = Array.from(new Set(values.filter((v): v is string => Boolean(v))))

  if (distinctDefined.length === 0) {
    return undefined
  }
  if (distinctDefined.length === 1) {
    return distinctDefined[0]
  }
  return `max(${distinctDefined.join(', ')})`
}

export const MINIMIZED_TRACK = '1.75rem'

export function allFixedAbsorberIndex(
  growable: readonly number[],
  maxAlongAxis: (index: number) => string | undefined
): number {
  if (growable.length === 0) {
    return -1
  }

  for (let idx = growable.length - 1; idx >= 0; idx--) {
    const candidateIndex = growable[idx]
    if (!maxAlongAxis(candidateIndex)) {
      return candidateIndex
    }
  }

  return -1
}

export function fixedTrackSize(
  node: LayoutNode,
  axis: 'row' | 'column',
  ctx: TrackContext
): string | null {
  if (node.type === 'group') {
    if (node.minimized) {
      return MINIMIZED_TRACK
    }

    const overrideField = axis === 'row' ? 'widthOverride' : 'heightOverride'

    const extractDeclaredSize = (paneId: string): string | null => {
      const sizing = (ctx.paneFor(paneId)?.data ?? {}) as PaneSizing
      const declaredCss = (axis === 'row' ? sizing.width : sizing.height) ?? null
      const liveOverride = ctx.overrides[paneId]?.[overrideField]

      if (declaredCss !== null && liveOverride !== undefined) {
        return `${liveOverride}px`
      }

      return declaredCss
    }

    const activeIds = shownPaneIds(node, ctx)
    const rawSizes = activeIds.map(extractDeclaredSize)
    const validSizes = rawSizes.filter((s): s is string => s !== null)

    if (validSizes.length === 0) {
      return null
    }

    if (
      rawSizes.length !== validSizes.length &&
      activeIds.some(id => paneChrome(ctx.paneFor(id)).placement === 'main')
    ) {
      return null
    }

    return cssMax(validSizes) ?? null
  }

  const activeChildren = node.children.filter(child => !subtreeGone(child, ctx))
  const childTrackSizes = activeChildren.map(child => fixedTrackSize(child, axis, ctx))

  if (node.orientation === axis) {
    if (childTrackSizes.length === 0 || childTrackSizes.some(size => size === null)) {
      return null
    }

    return childTrackSizes.length === 1
      ? childTrackSizes[0]
      : `calc(${childTrackSizes.join(' + ')})`
  }

  return cssMax(childTrackSizes) ?? null
}

export function subtreeGone(node: LayoutNode, ctx: TrackContext): boolean {
  const ids = allPaneIds(node)

  if (ids.length === 0 || !ids.every(ctx.paneGone)) {
    return false
  }

  return !ids.some(id => paneChrome(ctx.paneFor(id)).placement === 'main')
}

export function rootChildSide(
  child: LayoutNode,
  paneFor: (id: string) => Contribution | undefined
): 'left' | 'right' | null {
  const registeredPlacements = allPaneIds(child).map(id => paneChrome(paneFor(id)).placement)

  if (registeredPlacements.includes('main')) {
    return null
  }

  return registeredPlacements.includes('left') ? 'left' : 'right'
}

export function edgeFixedZone(
  node: LayoutNode,
  edge: 'start' | 'end',
  axis: 'row' | 'column',
  ctx: TrackContext
): GroupNode | null {
  if (node.type === 'group') {
    return fixedTrackSize(node, axis, ctx) !== null ? node : null
  }

  const validChildren = node.children.filter(child => !subtreeGone(child, ctx))

  if (node.orientation === axis) {
    const targetChild = edge === 'start' ? validChildren[0] : validChildren[validChildren.length - 1]
    return targetChild ? edgeFixedZone(targetChild, edge, axis, ctx) : null
  }

  for (const child of validChildren) {
    const matchedZone = edgeFixedZone(child, edge, axis, ctx)
    if (matchedZone) {
      return matchedZone
    }
  }

  return null
}
