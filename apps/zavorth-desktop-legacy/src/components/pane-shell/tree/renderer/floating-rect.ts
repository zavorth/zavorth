export type FloatingAnchor = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'

export interface FloatingRect {
  x: number
  y: number
  width: number
  height: number
}

export interface FloatingViewport {
  width: number
  height: number
  top: number
}

const MIN_VISIBLE_THRESHOLD = 48
export const FLOATING_MARGIN = 12
export const FLOATING_PLACEMENT = 'floating'

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

export function clampFloatingRect(
  rect: FloatingRect,
  viewport: FloatingViewport
): FloatingRect {
  const horizontalBound = Math.max(
    MIN_VISIBLE_THRESHOLD - rect.width,
    viewport.width - MIN_VISIBLE_THRESHOLD
  )
  const verticalBound = Math.max(
    viewport.top,
    viewport.height - MIN_VISIBLE_THRESHOLD
  )

  const boundedX = clamp(
    rect.x,
    Math.min(MIN_VISIBLE_THRESHOLD - rect.width, horizontalBound),
    horizontalBound
  )
  const boundedY = clamp(rect.y, viewport.top, verticalBound)

  return {
    ...rect,
    x: boundedX,
    y: boundedY
  }
}

export function anchoredRect(
  anchor: FloatingAnchor,
  size: { width: number; height: number },
  viewport: FloatingViewport
): FloatingRect {
  const isRightAnchored = anchor === 'bottom-right' || anchor === 'top-right'
  const isBottomAnchored = anchor === 'bottom-left' || anchor === 'bottom-right'

  const initialRect: FloatingRect = {
    ...size,
    x: isRightAnchored
      ? viewport.width - size.width - FLOATING_MARGIN
      : FLOATING_MARGIN,
    y: isBottomAnchored
      ? viewport.height - size.height - FLOATING_MARGIN
      : viewport.top + FLOATING_MARGIN
  }

  return clampFloatingRect(initialRect, viewport)
}

export function reflowRect(
  rect: FloatingRect,
  anchor: FloatingAnchor,
  previous: FloatingViewport,
  next: FloatingViewport
): FloatingRect {
  const isRightAnchored = anchor === 'bottom-right' || anchor === 'top-right'
  const isBottomAnchored = anchor === 'bottom-left' || anchor === 'bottom-right'

  const reflowedRect: FloatingRect = {
    ...rect,
    x: isRightAnchored ? rect.x + (next.width - previous.width) : rect.x,
    y: isBottomAnchored ? rect.y + (next.height - previous.height) : rect.y
  }

  return clampFloatingRect(reflowedRect, next)
}

export function floatingPx(
  value: number | string | undefined,
  fallback: number
): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback
  }

  const parsed = Number.parseFloat(value ?? '')
  return Number.isFinite(parsed) ? parsed : fallback
}
