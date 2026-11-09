export interface HudDragPoint {
  readonly x: number
  readonly y: number
}

export interface HudDragSession {
  begin(cursor: HudDragPoint, windowOrigin: HudDragPoint): void
  origin(cursor: HudDragPoint): HudDragPoint | null
  end(): void
}

export class HudWindowDragSessionCoordinator implements HudDragSession {
  private grabAnchorDelta: HudDragPoint | null = null

  public begin(cursor: HudDragPoint, windowOrigin: HudDragPoint): void {
    this.grabAnchorDelta = {
      x: cursor.x - windowOrigin.x,
      y: cursor.y - windowOrigin.y
    }
  }

  public origin(cursor: HudDragPoint): HudDragPoint | null {
    if (!this.grabAnchorDelta) {
      return null
    }

    return {
      x: Math.round(cursor.x - this.grabAnchorDelta.x),
      y: Math.round(cursor.y - this.grabAnchorDelta.y)
    }
  }

  public end(): void {
    this.grabAnchorDelta = null
  }
}

export function createHudDragSession(): HudDragSession {
  return new HudWindowDragSessionCoordinator()
}
