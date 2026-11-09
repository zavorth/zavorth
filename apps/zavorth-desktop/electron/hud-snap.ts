export interface Point2D {
  readonly x: number
  readonly y: number
}

export interface Rect2D {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface Dimension2D {
  readonly width: number
  readonly height: number
}

export class HudSnapAnchorCalculator {
  private static readonly MINIMUM_ONSCREEN_MARGIN_PX = 40

  public static calculateAnchorOrigin(
    cursor: Point2D,
    anchor: Point2D,
    zoomFactor: number
  ): Point2D {
    const scale = Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1

    return {
      x: Math.round(cursor.x - anchor.x * scale),
      y: Math.round(cursor.y - anchor.y * scale)
    }
  }

  public static constrainWithinDisplayWorkArea(
    candidateOrigin: Point2D,
    windowDimensions: Dimension2D,
    workArea: Rect2D
  ): Point2D {
    const boundMaxX = workArea.x + workArea.width - this.MINIMUM_ONSCREEN_MARGIN_PX
    const boundMinX = workArea.x + this.MINIMUM_ONSCREEN_MARGIN_PX - windowDimensions.width
    const boundMaxY = workArea.y + workArea.height - this.MINIMUM_ONSCREEN_MARGIN_PX
    const boundMinY = workArea.y + this.MINIMUM_ONSCREEN_MARGIN_PX - windowDimensions.height

    return {
      x: Math.min(Math.max(candidateOrigin.x, boundMinX), boundMaxX),
      y: Math.min(Math.max(candidateOrigin.y, boundMinY), boundMaxY)
    }
  }

  public static computeSnappingBounds(
    cursor: Point2D,
    anchor: Point2D,
    windowDimensions: Dimension2D,
    zoomFactor: number,
    workArea: Rect2D
  ): Point2D {
    const unconstrainedOrigin = this.calculateAnchorOrigin(cursor, anchor, zoomFactor)
    return this.constrainWithinDisplayWorkArea(unconstrainedOrigin, windowDimensions, workArea)
  }
}

export function windowOriginForCursorAnchor(cursor: Point2D, anchor: Point2D, zoomFactor: number): Point2D {
  return HudSnapAnchorCalculator.calculateAnchorOrigin(cursor, anchor, zoomFactor)
}

export function clampHudOrigin(
  origin: Point2D,
  windowSize: Pick<Rect2D, 'width' | 'height'>,
  workArea: Rect2D
): Point2D {
  return HudSnapAnchorCalculator.constrainWithinDisplayWorkArea(origin, windowSize, workArea)
}

export function snapHudBounds(
  cursor: Point2D,
  anchor: Point2D,
  windowSize: Pick<Rect2D, 'width' | 'height'>,
  zoomFactor: number,
  workArea: Rect2D
): Point2D {
  return HudSnapAnchorCalculator.computeSnappingBounds(cursor, anchor, windowSize, zoomFactor, workArea)
}
