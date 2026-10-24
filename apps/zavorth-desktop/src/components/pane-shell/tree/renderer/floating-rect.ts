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

const MINIMUM_VISIBLE_PIXELS = 48

export const FLOATING_MARGIN = 12

export const FLOATING_PLACEMENT = 'floating'

export const clamp = (val: number, min: number, max: number): number =>
  Math.min(Math.max(val, min), max)

export function clampFloatingRect(rect: FloatingRect, viewport: FloatingViewport): FloatingRect {
  const horizontalBound = Math.max(MINIMUM_VISIBLE_PIXELS - rect.width, viewport.width - MINIMUM_VISIBLE_PIXELS)
  const verticalBound = Math.max(viewport.top, viewport.height - MINIMUM_VISIBLE_PIXELS)

  return {
    ...rect,
    x: clamp(rect.x, Math.min(MINIMUM_VISIBLE_PIXELS - rect.width, horizontalBound), horizontalBound),
    y: clamp(rect.y, viewport.top, verticalBound)
  }
}

export function anchoredRect(
  anchor: FloatingAnchor,
  dimensions: { width: number; height: number },
  viewport: FloatingViewport
): FloatingRect {
  const isRightSide = anchor === 'bottom-right' || anchor === 'top-right'
  const isBottomSide = anchor === 'bottom-left' || anchor === 'bottom-right'

  const computedRect: FloatingRect = {
    ...dimensions,
    x: isRightSide ? viewport.width - dimensions.width - FLOATING_MARGIN : FLOATING_MARGIN,
    y: isBottomSide ? viewport.height - dimensions.height - FLOATING_MARGIN : viewport.top + FLOATING_MARGIN
  }

  return clampFloatingRect(computedRect, viewport)
}

export function reflowRect(
  rect: FloatingRect,
  anchor: FloatingAnchor,
  previousViewport: FloatingViewport,
  nextViewport: FloatingViewport
): FloatingRect {
  const isRightSide = anchor === 'bottom-right' || anchor === 'top-right'
  const isBottomSide = anchor === 'bottom-left' || anchor === 'bottom-right'

  const deltaX = isRightSide ? nextViewport.width - previousViewport.width : 0
  const deltaY = isBottomSide ? nextViewport.height - previousViewport.height : 0

  return clampFloatingRect(
    {
      ...rect,
      x: rect.x + deltaX,
      y: rect.y + deltaY
    },
    nextViewport
  )
}

export function floatingPx(value: number | string | undefined, fallback: number): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback
  }

  const parsed = Number.parseFloat(value ?? '')
  return Number.isFinite(parsed) ? parsed : fallback
}
