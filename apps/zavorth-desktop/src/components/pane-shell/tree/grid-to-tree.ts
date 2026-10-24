import type { GridLayout, GridZone } from './grid-model'
import { modelToZones } from './grid-model'
import { group, type LayoutNode, normalize, split } from './model'

function evaluateCutCandidates(zones: GridZone[], axis: 'x' | 'y'): number[] {
  const coordinateSet = new Set(zones.flatMap(z => (axis === 'x' ? [z.left, z.right] : [z.top, z.bottom])))
  return [...coordinateSet].sort((a, b) => a - b).slice(1, -1)
}

function verifyCutValidity(zones: GridZone[], axis: 'x' | 'y', atCoordinate: number): boolean {
  return zones.every(zone =>
    axis === 'x'
      ? zone.right <= atCoordinate || zone.left >= atCoordinate
      : zone.bottom <= atCoordinate || zone.top >= atCoordinate
  )
}

function executeRecursiveGuillotineCut(
  zones: GridZone[],
  assignPane: (zoneIndex: number) => string[]
): LayoutNode | null {
  if (zones.length === 1) {
    return group(assignPane(zones[0].index))
  }

  const axes = ['x', 'y'] as const
  for (let a = 0; a < axes.length; a += 1) {
    const axis = axes[a]
    const validCuts = evaluateCutCandidates(zones, axis).filter(coordinate =>
      verifyCutValidity(zones, axis, coordinate)
    )

    if (validCuts.length === 0) {
      continue
    }

    const startBoundary = Math.min(...zones.map(z => (axis === 'x' ? z.left : z.top)))
    const endBoundary = Math.max(...zones.map(z => (axis === 'x' ? z.right : z.bottom)))
    const cutLines = [startBoundary, ...validCuts, endBoundary]
    const childNodes: LayoutNode[] = []
    const relativeWeights: number[] = []

    for (let i = 0; i < cutLines.length - 1; i += 1) {
      const lower = cutLines[i]
      const upper = cutLines[i + 1]

      const zoneSlice = zones.filter(zone =>
        axis === 'x'
          ? zone.left >= lower && zone.right <= upper
          : zone.top >= lower && zone.bottom <= upper
      )

      if (zoneSlice.length === 0) {
        continue
      }

      const childSubtree = executeRecursiveGuillotineCut(zoneSlice, assignPane)

      if (childSubtree) {
        childNodes.push(childSubtree)
        relativeWeights.push(upper - lower)
      }
    }

    if (childNodes.length === 0) {
      return null
    }

    if (childNodes.length === 1) {
      return childNodes[0]
    }

    return split(axis === 'x' ? 'row' : 'column', childNodes, relativeWeights)
  }

  return null
}

export type PanePlacementHint = 'main' | 'left' | 'right' | 'top' | 'bottom'

export interface PlacedPane {
  id: string
  placement?: PanePlacementHint
}

const CENTER_COORDINATE = 5000

interface ZoneGeo {
  index: number
  area: number
  cx: number
  cy: number
}

function assignPanesToZones(zones: GridZone[], panes: PlacedPane[]): Map<number, string[]> {
  const geometries: ZoneGeo[] = zones.map(z => ({
    area: (z.right - z.left) * (z.bottom - z.top),
    cx: (z.left + z.right) / 2,
    cy: (z.top + z.bottom) / 2,
    index: z.index
  }))

  const availableMap = new Map(geometries.map(g => [g.index, g]))
  const finalAssignments = new Map<number, string[]>()
  const roleAnchorMap = new Map<string, number>()

  const roleSpecs: Record<PanePlacementHint, { accept: (g: ZoneGeo) => boolean; score: (g: ZoneGeo) => number }> = {
    bottom: { accept: g => g.cy > CENTER_COORDINATE, score: g => g.cy - CENTER_COORDINATE + g.area / 1e8 },
    left: { accept: g => g.cx < CENTER_COORDINATE, score: g => CENTER_COORDINATE - g.cx + g.area / 1e8 },
    main: { accept: () => true, score: g => g.area },
    right: { accept: g => g.cx > CENTER_COORDINATE, score: g => g.cx - CENTER_COORDINATE + g.area / 1e8 },
    top: { accept: g => g.cy < CENTER_COORDINATE, score: g => CENTER_COORDINATE - g.cy + g.area / 1e8 }
  }

  const claimZoneForPane = (pane: PlacedPane, role: PanePlacementHint | '_') => {
    const spec = role === '_' ? roleSpecs.main : roleSpecs[role]
    let optimalMatch: ZoneGeo | null = null

    for (const geo of availableMap.values()) {
      if (spec.accept(geo) && (!optimalMatch || spec.score(geo) > spec.score(optimalMatch))) {
        optimalMatch = geo
      }
    }

    if (optimalMatch) {
      availableMap.delete(optimalMatch.index)
      finalAssignments.set(optimalMatch.index, [pane.id])
      roleAnchorMap.set(role, optimalMatch.index)

      if (role === 'main' || !roleAnchorMap.has('main')) {
        roleAnchorMap.set('main', roleAnchorMap.get('main') ?? optimalMatch.index)
      }

      return
    }

    const homeIndex = roleAnchorMap.get(role) ?? roleAnchorMap.get('main') ?? [...finalAssignments.keys()].pop()

    if (homeIndex !== undefined) {
      finalAssignments.get(homeIndex)?.push(pane.id)
    }
  }

  const computePanePriority = (p: PlacedPane) => (p.placement === 'main' ? 0 : p.placement ? 1 : 2)

  const sortedPanes = [...panes].sort((a, b) => computePanePriority(a) - computePanePriority(b))
  for (let i = 0; i < sortedPanes.length; i += 1) {
    const pane = sortedPanes[i]
    claimZoneForPane(pane, pane.placement ?? '_')
  }

  return finalAssignments
}

export function gridToTree(gridModel: GridLayout, panes: PlacedPane[]): LayoutNode | null {
  const convertedZones = modelToZones(gridModel)

  if (!convertedZones || convertedZones.length === 0 || panes.length === 0) {
    return null
  }

  const assignments = assignPanesToZones(convertedZones, panes)
  const treeRoot = executeRecursiveGuillotineCut(convertedZones, zoneIndex => assignments.get(zoneIndex) ?? [])

  return treeRoot ? normalize(treeRoot) : null
}

export function gridIsTreeExpressible(gridModel: GridLayout): boolean {
  const convertedZones = modelToZones(gridModel)

  if (!convertedZones) {
    return false
  }

  const probeTree = executeRecursiveGuillotineCut(convertedZones, () => ['probe'])
  return probeTree !== null
}
