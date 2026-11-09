export const FADE_IN_DURATION_MILLIS = 200
export const FLASH_ZONES_DURATION_MILLIS = 700
export const DEFAULT_SENSITIVITY_RADIUS = 20
const OVERLAPPING_CENTERS_SENSITIVITY = 75

export type OverlappingZonesAlgorithm =
  | 'Smallest'
  | 'Largest'
  | 'Positional'
  | 'ClosestCenter'

export interface ZoneRect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface EngineZone {
  id: string
  rect: ZoneRect
}

export interface Point {
  x: number
  y: number
}

const computeZoneArea = (zone: EngineZone): number =>
  Math.max(0, zone.rect.right - zone.rect.left) *
  Math.max(0, zone.rect.bottom - zone.rect.top)

export function getAnimationAlpha(
  startedAtMs: number,
  nowMs: number,
  autoHide: boolean
): number {
  const elapsedMs = nowMs - startedAtMs

  if (autoHide && elapsedMs > FLASH_ZONES_DURATION_MILLIS) {
    return 0
  }

  return Math.min(Math.max(elapsedMs / FADE_IN_DURATION_MILLIS, 0.001), 1)
}

export interface ZoneColors {
  primaryColor: string
  borderColor: string
  highlightColor: string
  numberColor: string
  highlightOpacity: number
}

export const FANCYZONES_DEFAULT_COLORS: ZoneColors = {
  primaryColor: '#F5FCFF',
  borderColor: '#FFFFFF',
  highlightColor: '#008CFF',
  numberColor: '#000000',
  highlightOpacity: 50
}

export function systemThemeZoneColors(): ZoneColors {
  return {
    primaryColor: 'var(--ui-bg-editor)',
    borderColor: 'var(--ui-accent)',
    highlightColor: 'var(--ui-accent)',
    numberColor: 'var(--ui-text-primary)',
    highlightOpacity: 50
  }
}

function resolveZonePriority(
  zoneMap: Map<string, EngineZone>,
  capturedIds: string[],
  predicate: (first: EngineZone, second: EngineZone) => boolean
): string[] {
  let winningIdx = 0

  for (let idx = 1; idx < capturedIds.length; idx++) {
    const candidate = zoneMap.get(capturedIds[idx])!
    const incumbent = zoneMap.get(capturedIds[winningIdx])!
    if (predicate(candidate, incumbent)) {
      winningIdx = idx
    }
  }

  return [capturedIds[winningIdx]]
}

function resolvePositionalSubregion(
  zoneMap: Map<string, EngineZone>,
  capturedIds: string[],
  targetPoint: Point,
  sensitivityRadius: number
): string[] {
  const halfRadius = sensitivityRadius / 2
  const inflate = (r: ZoneRect): ZoneRect => ({
    top: r.top - halfRadius,
    bottom: r.bottom + halfRadius,
    left: r.left - halfRadius,
    right: r.right + halfRadius
  })

  let intersection = inflate(zoneMap.get(capturedIds[0])!.rect)

  for (let idx = 1; idx < capturedIds.length; idx++) {
    const current = inflate(zoneMap.get(capturedIds[idx])!.rect)
    intersection = {
      top: Math.max(intersection.top, current.top),
      left: Math.max(intersection.left, current.left),
      bottom: Math.min(intersection.bottom, current.bottom),
      right: Math.min(intersection.right, current.right)
    }
  }

  const effectiveWidth = Math.max(intersection.right - intersection.left, 1)
  const effectiveHeight = Math.max(intersection.bottom - intersection.top, 1)
  const isVerticalDominant = effectiveHeight > effectiveWidth

  let selectedIndex: number
  if (isVerticalDominant) {
    selectedIndex = Math.floor(
      ((targetPoint.y - intersection.top) * capturedIds.length) / effectiveHeight
    )
  } else {
    selectedIndex = Math.floor(
      ((targetPoint.x - intersection.left) * capturedIds.length) / effectiveWidth
    )
  }

  const boundedIndex = Math.min(Math.max(selectedIndex, 0), capturedIds.length - 1)
  return [capturedIds[boundedIndex]]
}

function resolveClosestCenter(
  zoneMap: Map<string, EngineZone>,
  capturedIds: string[],
  targetPoint: Point
): string[] {
  const computeCenter = (z: EngineZone): Point => ({
    x: (z.rect.right + z.rect.left) / 2,
    y: (z.rect.top + z.rect.bottom) / 2
  })

  const squaredDistance = (p1: Point, p2: Point): number =>
    (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2

  const evaluateProximity = (z1: EngineZone, z2: EngineZone): boolean => {
    const c1 = computeCenter(z1)
    const c2 = computeCenter(z2)
    if (squaredDistance(c1, c2) > OVERLAPPING_CENTERS_SENSITIVITY) {
      return squaredDistance(c1, targetPoint) < squaredDistance(c2, targetPoint)
    }
    return computeZoneArea(z1) < computeZoneArea(z2)
  }

  return resolveZonePriority(zoneMap, capturedIds, evaluateProximity)
}

export function zonesFromPoint(
  zoneList: EngineZone[],
  pt: Point,
  sensitivityRadius = DEFAULT_SENSITIVITY_RADIUS,
  overlappingAlgorithm: OverlappingZonesAlgorithm = 'Smallest'
): string[] {
  const zoneMap = new Map(zoneList.map(z => [z.id, z]))
  const broadCaptureIds: string[] = []
  const strictCaptureIds: string[] = []

  for (const zone of zoneList) {
    const { left, top, right, bottom } = zone.rect

    if (
      left - sensitivityRadius <= pt.x &&
      pt.x <= right + sensitivityRadius &&
      top - sensitivityRadius <= pt.y &&
      pt.y <= bottom + sensitivityRadius
    ) {
      broadCaptureIds.push(zone.id)
    }

    if (left <= pt.x && pt.x < right && top <= pt.y && pt.y < bottom) {
      strictCaptureIds.push(zone.id)
    }
  }

  if (broadCaptureIds.length === 1 && strictCaptureIds.length === 0) {
    return []
  }

  let hasIntersectingZones = false
  intersectionDetection: for (let i = 0; i < broadCaptureIds.length; i++) {
    for (let j = i + 1; j < broadCaptureIds.length; j++) {
      const rectA = zoneMap.get(broadCaptureIds[i])!.rect
      const rectB = zoneMap.get(broadCaptureIds[j])!.rect

      const verticalOverlap =
        Math.max(rectA.top, rectB.top) + sensitivityRadius <
        Math.min(rectA.bottom, rectB.bottom)
      const horizontalOverlap =
        Math.max(rectA.left, rectB.left) + sensitivityRadius <
        Math.min(rectA.right, rectB.right)

      if (verticalOverlap && horizontalOverlap) {
        hasIntersectingZones = true
        break intersectionDetection
      }
    }
  }

  if (hasIntersectingZones) {
    switch (overlappingAlgorithm) {
      case 'Smallest':
        return resolveZonePriority(
          zoneMap,
          broadCaptureIds,
          (a, b) => computeZoneArea(a) < computeZoneArea(b)
        )
      case 'Largest':
        return resolveZonePriority(
          zoneMap,
          broadCaptureIds,
          (a, b) => computeZoneArea(a) > computeZoneArea(b)
        )
      case 'Positional':
        return resolvePositionalSubregion(
          zoneMap,
          broadCaptureIds,
          pt,
          sensitivityRadius
        )
      case 'ClosestCenter':
        return resolveClosestCenter(zoneMap, broadCaptureIds, pt)
    }
  }

  return broadCaptureIds
}

export function primaryZone(
  zoneList: EngineZone[],
  highlighted: string[],
  pt: Point
): string | null {
  if (highlighted.length === 0) {
    return null
  }

  if (highlighted.length === 1) {
    return highlighted[0]
  }

  const zoneMap = new Map(zoneList.map(z => [z.id, z]))
  return resolveClosestCenter(zoneMap, highlighted, pt)[0] ?? highlighted[0]
}

export function getCombinedZoneRange(
  zoneList: EngineZone[],
  initialZones: string[],
  finalZones: string[]
): string[] {
  const zoneMap = new Map(zoneList.map(z => [z.id, z]))
  const unionSet = Array.from(new Set([...initialZones, ...finalZones]))

  let enclosingBounds: ZoneRect | null = null

  for (const id of unionSet) {
    const zone = zoneMap.get(id)
    if (zone) {
      const { left, top, right, bottom } = zone.rect
      if (!enclosingBounds) {
        enclosingBounds = { left, top, right, bottom }
      } else {
        enclosingBounds.left = Math.min(enclosingBounds.left, left)
        enclosingBounds.top = Math.min(enclosingBounds.top, top)
        enclosingBounds.right = Math.max(enclosingBounds.right, right)
        enclosingBounds.bottom = Math.max(enclosingBounds.bottom, bottom)
      }
    }
  }

  const rangeZones: string[] = []
  if (enclosingBounds) {
    for (const zone of zoneList) {
      const { left, top, right, bottom } = zone.rect
      if (
        enclosingBounds.left <= left &&
        right <= enclosingBounds.right &&
        enclosingBounds.top <= top &&
        bottom <= enclosingBounds.bottom
      ) {
        rangeZones.push(zone.id)
      }
    }
  }

  return rangeZones
}

export class HighlightedZones {
  private activeZoneIds: string[] = []
  private originZoneIds: string[] = []

  public zones(): readonly string[] {
    return this.activeZoneIds
  }

  public empty(): boolean {
    return this.activeZoneIds.length === 0
  }

  public update(
    zoneList: EngineZone[],
    point: Point,
    selectManyZones: boolean
  ): boolean {
    let nextHighlightSet = zonesFromPoint(zoneList, point)

    if (selectManyZones) {
      if (this.originZoneIds.length === 0) {
        this.originZoneIds = nextHighlightSet
      } else {
        nextHighlightSet = getCombinedZoneRange(
          zoneList,
          this.originZoneIds,
          nextHighlightSet
        )
      }
    } else {
      this.originZoneIds = []
    }

    const hasStateChanged =
      nextHighlightSet.length !== this.activeZoneIds.length ||
      nextHighlightSet.some((id, idx) => id !== this.activeZoneIds[idx])

    this.activeZoneIds = nextHighlightSet
    return hasStateChanged
  }

  public reset(): void {
    this.activeZoneIds = []
    this.originZoneIds = []
  }
}
