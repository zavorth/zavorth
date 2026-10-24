export const FADE_IN_DURATION_MILLIS = 200
export const FLASH_ZONES_DURATION_MILLIS = 700
export const DEFAULT_SENSITIVITY_RADIUS = 20
const OVERLAPPING_CENTERS_SENSITIVITY = 75

export type OverlappingZonesAlgorithm = 'Smallest' | 'Largest' | 'Positional' | 'ClosestCenter'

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

export interface ZoneColors {
  primaryColor: string
  borderColor: string
  highlightColor: string
  numberColor: string
  highlightOpacity: number
}

export const defaultZoneColors: ZoneColors = {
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

const computeZoneArea = (zone: EngineZone): number =>
  Math.max(0, zone.rect.right - zone.rect.left) * Math.max(0, zone.rect.bottom - zone.rect.top)

export function getAnimationAlpha(startedAtMs: number, nowMs: number, autoHide: boolean): number {
  const elapsedMillis = nowMs - startedAtMs

  if (autoHide && elapsedMillis > FLASH_ZONES_DURATION_MILLIS) {
    return 0
  }

  return Math.min(1, Math.max(0.001, elapsedMillis / FADE_IN_DURATION_MILLIS))
}

function selectZoneWithPriority(
  zonesMap: Map<string, EngineZone>,
  captured: string[],
  isHigherPriority: (a: EngineZone, b: EngineZone) => boolean
): string[] {
  let selectedIndex = 0

  for (let i = 1; i < captured.length; i++) {
    const candidate = zonesMap.get(captured[i])
    const currentBest = zonesMap.get(captured[selectedIndex])
    if (candidate && currentBest && isHigherPriority(candidate, currentBest)) {
      selectedIndex = i
    }
  }

  return [captured[selectedIndex]]
}

function selectZonePositional(
  zonesMap: Map<string, EngineZone>,
  captured: string[],
  pt: Point,
  sensitivityRadius: number
): string[] {
  const expandRect = (r: ZoneRect): ZoneRect => ({
    top: r.top - sensitivityRadius / 2,
    bottom: r.bottom + sensitivityRadius / 2,
    left: r.left - sensitivityRadius / 2,
    right: r.right + sensitivityRadius / 2
  })

  let intersection = expandRect(zonesMap.get(captured[0])!.rect)

  for (let i = 1; i < captured.length; i++) {
    const r = expandRect(zonesMap.get(captured[i])!.rect)
    intersection = {
      top: Math.max(intersection.top, r.top),
      left: Math.max(intersection.left, r.left),
      bottom: Math.min(intersection.bottom, r.bottom),
      right: Math.min(intersection.right, r.right)
    }
  }

  const width = Math.max(intersection.right - intersection.left, 1)
  const height = Math.max(intersection.bottom - intersection.top, 1)
  const isVertical = height > width

  const rawIdx = isVertical
    ? Math.floor(((pt.y - intersection.top) * captured.length) / height)
    : Math.floor(((pt.x - intersection.left) * captured.length) / width)

  const boundedIndex = Math.min(Math.max(rawIdx, 0), captured.length - 1)
  return [captured[boundedIndex]]
}

function selectZoneClosestCenter(
  zonesMap: Map<string, EngineZone>,
  captured: string[],
  pt: Point
): string[] {
  const getCenterOfZone = (z: EngineZone): Point => ({
    x: (z.rect.left + z.rect.right) / 2,
    y: (z.rect.top + z.rect.bottom) / 2
  })

  const squaredDistance = (p1: Point, p2: Point): number =>
    (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2

  const isZoneCloser = (z1: EngineZone, z2: EngineZone): boolean => {
    const center1 = getCenterOfZone(z1)
    const center2 = getCenterOfZone(z2)

    if (squaredDistance(center1, center2) > OVERLAPPING_CENTERS_SENSITIVITY) {
      return squaredDistance(center1, pt) < squaredDistance(center2, pt)
    }

    return computeZoneArea(z1) < computeZoneArea(z2)
  }

  return selectZoneWithPriority(zonesMap, captured, isZoneCloser)
}

export function zonesFromPoint(
  zoneList: EngineZone[],
  pt: Point,
  sensitivityRadius: number = DEFAULT_SENSITIVITY_RADIUS,
  overlappingAlgorithm: OverlappingZonesAlgorithm = 'Smallest'
): string[] {
  const zonesMap = new Map(zoneList.map(z => [z.id, z]))
  const capturedZones: string[] = []
  const strictlyCapturedZones: string[] = []

  for (const zone of zoneList) {
    const r = zone.rect

    if (
      r.left - sensitivityRadius <= pt.x &&
      pt.x <= r.right + sensitivityRadius &&
      r.top - sensitivityRadius <= pt.y &&
      pt.y <= r.bottom + sensitivityRadius
    ) {
      capturedZones.push(zone.id)
    }

    if (r.left <= pt.x && pt.x < r.right && r.top <= pt.y && pt.y < r.bottom) {
      strictlyCapturedZones.push(zone.id)
    }
  }

  if (capturedZones.length === 1 && strictlyCapturedZones.length === 0) {
    return []
  }

  let hasOverlap = false

  outerLoop: for (let i = 0; i < capturedZones.length; i++) {
    for (let j = i + 1; j < capturedZones.length; j++) {
      const rectI = zonesMap.get(capturedZones[i])!.rect
      const rectJ = zonesMap.get(capturedZones[j])!.rect

      if (
        Math.max(rectI.top, rectJ.top) + sensitivityRadius < Math.min(rectI.bottom, rectJ.bottom) &&
        Math.max(rectI.left, rectJ.left) + sensitivityRadius < Math.min(rectI.right, rectJ.right)
      ) {
        hasOverlap = true
        break outerLoop
      }
    }
  }

  if (hasOverlap) {
    switch (overlappingAlgorithm) {
      case 'Smallest':
        return selectZoneWithPriority(zonesMap, capturedZones, (a, b) => computeZoneArea(a) < computeZoneArea(b))
      case 'Largest':
        return selectZoneWithPriority(zonesMap, capturedZones, (a, b) => computeZoneArea(a) > computeZoneArea(b))
      case 'Positional':
        return selectZonePositional(zonesMap, capturedZones, pt, sensitivityRadius)
      case 'ClosestCenter':
        return selectZoneClosestCenter(zonesMap, capturedZones, pt)
    }
  }

  return capturedZones
}

export function primaryZone(zoneList: EngineZone[], highlighted: string[], pt: Point): string | null {
  if (highlighted.length === 0) {
    return null
  }

  if (highlighted.length === 1) {
    return highlighted[0]
  }

  const zonesMap = new Map(zoneList.map(z => [z.id, z]))
  return selectZoneClosestCenter(zonesMap, highlighted, pt)[0] ?? highlighted[0]
}

export function getCombinedZoneRange(
  zoneList: EngineZone[],
  initialZones: string[],
  finalZones: string[]
): string[] {
  const zonesMap = new Map(zoneList.map(z => [z.id, z]))
  const combinedZoneIds = Array.from(new Set([...initialZones, ...finalZones]))

  let boundingRect: ZoneRect | null = null

  for (const zoneId of combinedZoneIds) {
    const zone = zonesMap.get(zoneId)
    if (zone) {
      const r = zone.rect
      if (!boundingRect) {
        boundingRect = { ...r }
      } else {
        boundingRect.left = Math.min(boundingRect.left, r.left)
        boundingRect.top = Math.min(boundingRect.top, r.top)
        boundingRect.right = Math.max(boundingRect.right, r.right)
        boundingRect.bottom = Math.max(boundingRect.bottom, r.bottom)
      }
    }
  }

  const resultIds: string[] = []

  if (boundingRect) {
    for (const zone of zoneList) {
      const r = zone.rect
      if (
        boundingRect.left <= r.left &&
        r.right <= boundingRect.right &&
        boundingRect.top <= r.top &&
        r.bottom <= boundingRect.bottom
      ) {
        resultIds.push(zone.id)
      }
    }
  }

  return resultIds
}

export class HighlightedZones {
  private activeZones: string[] = []
  private originZones: string[] = []

  zones(): readonly string[] {
    return this.activeZones
  }

  empty(): boolean {
    return this.activeZones.length === 0
  }

  update(zoneList: EngineZone[], point: Point, selectManyZones: boolean): boolean {
    let computedHighlightZones = zonesFromPoint(zoneList, point)

    if (selectManyZones) {
      if (this.originZones.length === 0) {
        this.originZones = computedHighlightZones
      } else {
        computedHighlightZones = getCombinedZoneRange(zoneList, this.originZones, computedHighlightZones)
      }
    } else {
      this.originZones = []
    }

    const hasChanged =
      computedHighlightZones.length !== this.activeZones.length ||
      computedHighlightZones.some((id, idx) => id !== this.activeZones[idx])

    this.activeZones = computedHighlightZones
    return hasChanged
  }

  reset(): void {
    this.activeZones = []
    this.originZones = []
  }
}
