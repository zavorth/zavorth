import { TITLEBAR_HEIGHT } from '@/app/shell/titlebar'

export interface Ledge {
  left: number
  right: number
  y: number
}

const PERCH_SELECTORS = ['[data-slot="composer-surface"]', '[data-slot="profile-rail"]']
const FLOOR_BAR_SELECTOR = '[data-slot="statusbar"]'
const FEET_DROP_PX = 4
export const GROUND_EPS = 2

const getViewportWidth = (): number => window.innerWidth || 800
const getViewportHeight = (): number => window.innerHeight || 600

export const groundTop = (ledge: Ledge, petHeight: number): number => ledge.y - petHeight + FEET_DROP_PX

export const overlapsX = (from: Ledge, to: Ledge): boolean =>
  Math.min(from.right, to.right) > Math.max(from.left, to.left) + 2

export function resolveLedge(ledges: Ledge[], x: number, y: number, petHeight: number): Ledge {
  const bottom = y + petHeight
  let bestLedge: Ledge | null = null

  for (const ledge of ledges) {
    if (x < ledge.left - 2 || x > ledge.right + 2) {
      continue
    }

    if (ledge.y >= bottom - GROUND_EPS && (!bestLedge || ledge.y < bestLedge.y)) {
      bestLedge = ledge
    }
  }

  return bestLedge ?? ledges[0]!
}

function resolveFloorY(viewportW: number, viewportH: number, petHeight: number): number {
  const statusBar = document.querySelector(FLOOR_BAR_SELECTOR)

  if (statusBar) {
    const rect = statusBar.getBoundingClientRect()
    if (rect.width >= viewportW * 0.5 && viewportH - rect.bottom < 4 && rect.top - petHeight >= 0) {
      return rect.top
    }
  }

  return viewportH
}

export function snapshotLedges(petWidth: number, petHeight: number): Ledge[] {
  const width = getViewportWidth()
  const height = getViewportHeight()
  const ledges: Ledge[] = [
    {
      left: 0,
      right: Math.max(0, width - petWidth),
      y: resolveFloorY(width, height, petHeight)
    }
  ]

  for (const selector of PERCH_SELECTORS) {
    const element = document.querySelector(selector)
    if (!element) {
      continue
    }

    const rect = element.getBoundingClientRect()
    const left = Math.max(0, rect.left)
    const right = Math.min(width - petWidth, rect.right - petWidth)

    if (right <= left + 2 || rect.top - petHeight < 0 || rect.top > height - 8 || height - rect.top < 12) {
      continue
    }

    ledges.push({ left, right, y: rect.top })
  }

  return ledges
}

export function overlayLedge(petWidth: number): Ledge {
  const baseRem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const marginOffset = TITLEBAR_HEIGHT + (getViewportWidth() >= 640 ? 0.875 : 0.625) * baseRem

  return {
    left: marginOffset,
    right: Math.max(0, getViewportWidth() - marginOffset - petWidth),
    y: getViewportHeight() - marginOffset
  }
}
