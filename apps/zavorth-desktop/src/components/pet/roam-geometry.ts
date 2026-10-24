import { TITLEBAR_HEIGHT } from '@/app/shell/titlebar'

export interface Ledge {
  y: number
  left: number
  right: number
}

const PERCH_SELECTORS = ['[data-slot="composer-surface"]', '[data-slot="profile-rail"]']
const FLOOR_BAR_SELECTOR = '[data-slot="statusbar"]'
const FEET_DROP_PX = 4
export const GROUND_EPS = 2

const getViewportWidth = (): number => window.innerWidth || 800
const getViewportHeight = (): number => window.innerHeight || 600

export const groundTop = (ledge: Ledge, petH: number): number => ledge.y - petH + FEET_DROP_PX

export const overlapsX = (fromLedge: Ledge, toLedge: Ledge): boolean =>
  Math.min(fromLedge.right, toLedge.right) > Math.max(fromLedge.left, toLedge.left) + 2

export function resolveLedge(ledges: Ledge[], x: number, y: number, petH: number): Ledge {
  const bottomFeetPosition = y + petH
  let bestMatchingLedge: Ledge | null = null

  for (let i = 0; i < ledges.length; i += 1) {
    const candidate = ledges[i]
    if (x < candidate.left - 2 || x > candidate.right + 2) {
      continue
    }

    if (candidate.y >= bottomFeetPosition - GROUND_EPS && (!bestMatchingLedge || candidate.y < bestMatchingLedge.y)) {
      bestMatchingLedge = candidate
    }
  }

  return bestMatchingLedge ?? ledges[0]!
}

function resolveFloorY(width: number, height: number, petH: number): number {
  const statusbarElement = document.querySelector(FLOOR_BAR_SELECTOR)

  if (statusbarElement) {
    const rect = statusbarElement.getBoundingClientRect()

    if (rect.width >= width * 0.5 && height - rect.bottom < 4 && rect.top - petH >= 0) {
      return rect.top
    }
  }

  return height
}

export function snapshotLedges(petW: number, petH: number): Ledge[] {
  const currentWidth = getViewportWidth()
  const currentHeight = getViewportHeight()
  const detectedLedges: Ledge[] = [
    { left: 0, right: Math.max(0, currentWidth - petW), y: resolveFloorY(currentWidth, currentHeight, petH) }
  ]

  for (let i = 0; i < PERCH_SELECTORS.length; i += 1) {
    const el = document.querySelector(PERCH_SELECTORS[i])
    if (!el) {
      continue
    }

    const bounding = el.getBoundingClientRect()
    const leftBound = Math.max(0, bounding.left)
    const rightBound = Math.min(currentWidth - petW, bounding.right - petW)

    if (
      rightBound <= leftBound + 2 ||
      bounding.top - petH < 0 ||
      bounding.top > currentHeight - 8 ||
      currentHeight - bounding.top < 12
    ) {
      continue
    }

    detectedLedges.push({ left: leftBound, right: rightBound, y: bounding.top })
  }

  return detectedLedges
}

export function overlayLedge(petW: number): Ledge {
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const marginInset = TITLEBAR_HEIGHT + (getViewportWidth() >= 640 ? 0.875 : 0.625) * rootFontSize

  return {
    left: marginInset,
    right: Math.max(0, getViewportWidth() - marginInset - petW),
    y: getViewportHeight() - marginInset
  }
}
