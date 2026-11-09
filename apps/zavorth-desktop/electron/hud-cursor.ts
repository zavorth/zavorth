export interface ScreenPoint {
  readonly x: number
  readonly y: number
}

export interface WindowViewportBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export class HudViewportCoordinateProjector {
  public static mapScreenCursorToCssPixels(
    cursor: ScreenPoint,
    bounds: WindowViewportBounds,
    zoomFactor: number
  ): ScreenPoint | null {
    const relativeX = cursor.x - bounds.x
    const relativeY = cursor.y - bounds.y

    const isOutOfBounds =
      relativeX < 0 ||
      relativeY < 0 ||
      relativeX >= bounds.width ||
      relativeY >= bounds.height

    if (isOutOfBounds) {
      return null
    }

    const effectiveScale =
      Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1

    return {
      x: relativeX / effectiveScale,
      y: relativeY / effectiveScale
    }
  }
}

export function cursorPointInWindow(
  cursor: ScreenPoint,
  bounds: WindowViewportBounds,
  zoomFactor: number
): ScreenPoint | null {
  return HudViewportCoordinateProjector.mapScreenCursorToCssPixels(cursor, bounds, zoomFactor)
}
