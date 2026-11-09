import type { GridLayout, GridZone } from './grid-model'
import { modelToZones } from './grid-model'
import { group, type LayoutNode, normalize, split } from './model'

export type PanePlacementHint = 'main' | 'left' | 'right' | 'top' | 'bottom'

export interface PlacedPane {
  id: string
  placement?: PanePlacementHint
}

const CENTER_AXIS = 5000

interface ZoneMetric {
  index: number
  area: number
  cx: number
  cy: number
}

function findInternalCutCoordinates(zones: GridZone[], axis: 'x' | 'y'): number[] {
  const boundaryCoords = new Set(
    zones.flatMap(z => (axis === 'x' ? [z.left, z.right] : [z.top, z.bottom]))
  )
  return Array.from(boundaryCoords).sort((a, b) => a - b).slice(1, -1)
}

function isCleanPartitionCut(zones: GridZone[], axis: 'x' | 'y', at: number): boolean {
  return zones.every(z =>
    axis === 'x' ? z.right <= at || z.left >= at : z.bottom <= at || z.top >= at
  )
}

function partitionZones(
  zones: GridZone[],
  assignPane: (zoneIndex: number) => string[]
): LayoutNode | null {
  if (zones.length === 1) {
    return group(assignPane(zones[0].index))
  }

  const axes: ('x' | 'y')[] = ['x', 'y']
  for (const axis of axes) {
    const validCuts = findInternalCutCoordinates(zones, axis).filter(cut =>
      isCleanPartitionCut(zones, axis, cut)
    )

    if (validCuts.length === 0) {
      continue
    }

    const minBound = Math.min(...zones.map(z => (axis === 'x' ? z.left : z.top)))
    const maxBound = Math.max(...zones.map(z => (axis === 'x' ? z.right : z.bottom)))
    const partitionLines = [minBound, ...validCuts, maxBound]
    const childNodes: LayoutNode[] = []
    const segmentWeights: number[] = []

    for (let idx = 0; idx < partitionLines.length - 1; idx++) {
      const lower = partitionLines[idx]
      const upper = partitionLines[idx + 1]

      const segmentZones = zones.filter(z =>
        axis === 'x'
          ? z.left >= lower && z.right <= upper
          : z.top >= lower && z.bottom <= upper
      )

      if (segmentZones.length === 0) {
        continue
      }

      const node = partitionZones(segmentZones, assignPane)
      if (node) {
        childNodes.push(node)
        segmentWeights.push(upper - lower)
      }
    }

    if (childNodes.length === 0) {
      return null
    }

    if (childNodes.length === 1) {
      return childNodes[0]
    }

    return split(axis === 'x' ? 'row' : 'column', childNodes, segmentWeights)
  }

  return null
}

function mapZonesToPanes(
  zones: GridZone[],
  panes: PlacedPane[]
): Map<number, string[]> {
  const metrics: ZoneMetric[] = zones.map(z => ({
    index: z.index,
    area: (z.right - z.left) * (z.bottom - z.top),
    cx: (z.left + z.right) / 2,
    cy: (z.top + z.bottom) / 2
  }))

  const availableZones = new Map(metrics.map(m => [m.index, m]))
  const zoneAssignments = new Map<number, string[]>()
  const registeredRoleTargets = new Map<string, number>()

  const placementPolicies: Record<
    PanePlacementHint,
    { matches: (m: ZoneMetric) => boolean; rank: (m: ZoneMetric) => number }
  > = {
    main: { matches: () => true, rank: m => m.area },
    left: {
      matches: m => m.cx < CENTER_AXIS,
      rank: m => CENTER_AXIS - m.cx + m.area / 1e8
    },
    right: {
      matches: m => m.cx > CENTER_AXIS,
      rank: m => m.cx - CENTER_AXIS + m.area / 1e8
    },
    top: {
      matches: m => m.cy < CENTER_AXIS,
      rank: m => CENTER_AXIS - m.cy + m.area / 1e8
    },
    bottom: {
      matches: m => m.cy > CENTER_AXIS,
      rank: m => m.cy - CENTER_AXIS + m.area / 1e8
    }
  }

  const claimZone = (pane: PlacedPane, targetRole: PanePlacementHint | 'unspecified') => {
    const policy =
      targetRole === 'unspecified'
        ? placementPolicies.main
        : placementPolicies[targetRole]

    let optimalZone: ZoneMetric | null = null
    for (const metric of availableZones.values()) {
      if (
        policy.matches(metric) &&
        (!optimalZone || policy.rank(metric) > policy.rank(optimalZone))
      ) {
        optimalZone = metric
      }
    }

    if (optimalZone) {
      availableZones.delete(optimalZone.index)
      zoneAssignments.set(optimalZone.index, [pane.id])
      registeredRoleTargets.set(targetRole, optimalZone.index)

      if (targetRole === 'main' || !registeredRoleTargets.has('main')) {
        registeredRoleTargets.set('main', registeredRoleTargets.get('main') ?? optimalZone.index)
      }
      return
    }

    const fallbackHome =
      registeredRoleTargets.get(targetRole) ??
      registeredRoleTargets.get('main') ??
      Array.from(zoneAssignments.keys()).pop()

    if (fallbackHome !== undefined) {
      zoneAssignments.get(fallbackHome)?.push(pane.id)
    }
  }

  const rolePriority = (p: PlacedPane): number =>
    p.placement === 'main' ? 0 : p.placement ? 1 : 2

  const sortedPanes = Array.from(panes).sort(
    (a, b) => rolePriority(a) - rolePriority(b)
  )

  for (const pane of sortedPanes) {
    claimZone(pane, pane.placement ?? 'unspecified')
  }

  return zoneAssignments
}

export function gridToTree(
  gridModel: GridLayout,
  panes: PlacedPane[]
): LayoutNode | null {
  const zones = modelToZones(gridModel)
  if (!zones || zones.length === 0 || panes.length === 0) {
    return null
  }

  const assignments = mapZonesToPanes(zones, panes)
  const treeRoot = partitionZones(zones, zoneIndex => assignments.get(zoneIndex) ?? [])

  return treeRoot ? normalize(treeRoot) : null
}

export function gridIsTreeExpressible(gridModel: GridLayout): boolean {
  const zones = modelToZones(gridModel)
  if (!zones) {
    return false
  }

  const validationProbe = partitionZones(zones, () => ['probe'])
  return validationProbe !== null
}
