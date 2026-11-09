import { getCategoryStyle, rgba } from './color'
import { clamp, nodeRadius } from './geometry'
import type {
  FadeBuckets,
  MemoryCard,
  Palette,
  Ring,
  RingLabelRect,
  SimLink,
  SimNode,
  Viewport
} from './types'

export interface Scene {
  adjacency: Map<string, Set<string>>
  byId: Map<string, SimNode>
  ctx: CanvasRenderingContext2D
  dpr: number
  fades: FadeBuckets
  focusId: null | string
  hoverId: null | string
  hoverLink: null | string
  hoverRing: null | number
  links: SimLink[]
  memById: Map<string, MemoryCard>
  nodes: SimNode[]
  palette: Palette
  reveal: number
  rings: Ring[]
  selectedRing: null | number
  size: { h: number; w: number }
  snapMotion?: boolean
  vp: Viewport
}

export interface DrawResult {
  animating: boolean
  ringLabelRects: RingLabelRect[]
}


export function drawScene(scene: Scene): DrawResult {
  const {
    adjacency,
    byId,
    ctx,
    dpr,
    fades,
    focusId,
    hoverLink,
    links,
    memById,
    nodes,
    palette,
    size,
    vp
  } = scene

  const { h, w } = size
  const { darkTheme } = palette
  let animating = false
  const ringLabelRects: RingLabelRect[] = []

  const fadeAlpha = (
    bucket: Map<string, number>,
    key: string,
    target: number,
    snapUp = false
  ) => {
    const targetAlpha = clamp(target, 0, 1)
    const prev = bucket.get(key)

    if (scene.snapMotion || prev == null || (snapUp && targetAlpha > prev)) {
      bucket.set(key, targetAlpha)
      return targetAlpha
    }

    const rate = targetAlpha > prev ? 0.28 : 0.22
    const next = prev + (targetAlpha - prev) * rate

    if (Math.abs(next - targetAlpha) < 0.01) {
      bucket.set(key, targetAlpha)
      return targetAlpha
    }

    animating = true
    bucket.set(key, next)
    return next
  }

  const projX = (wx: number) => wx * vp.k + vp.x
  const projY = (wy: number) => wy * vp.k + vp.y

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  // 1. Obsidian Pure Matte Background (#18181b / #1c1c1c in dark mode)
  ctx.fillStyle = darkTheme ? '#18181b' : '#fafafa'
  ctx.fillRect(0, 0, w, h)

  const focusSet = focusId ? (adjacency.get(focusId) ?? new Set<string>()) : null

  // 2. Obsidian Thin Razor-Sharp Network Links
  for (const link of links) {
    const s = typeof link.source === 'object' ? link.source : byId.get(String(link.source))
    const t = typeof link.target === 'object' ? link.target : byId.get(String(link.target))
    if (!s || !t) continue

    const key = `${s.id}->${t.id}`
    const isConnectedToFocus =
      !!focusId &&
      (s.id === focusId || t.id === focusId || (!!focusSet && focusSet.has(s.id) && focusSet.has(t.id)))

    const isHovered = key === hoverLink
    const targetAlpha = isConnectedToFocus ? 0.75 : isHovered ? 0.6 : focusId ? 0.04 : 0.16
    const linkAlpha = fadeAlpha(fades.links, key, targetAlpha, isConnectedToFocus)

    if (linkAlpha < 0.005) continue

    const x1 = projX(s.x)
    const y1 = projY(s.y)
    const x2 = projX(t.x)
    const y2 = projY(t.y)

    ctx.strokeStyle = darkTheme
      ? isConnectedToFocus
        ? `rgba(244, 244, 245, ${linkAlpha})`
        : `rgba(161, 161, 170, ${linkAlpha})`
      : isConnectedToFocus
        ? `rgba(39, 39, 42, ${linkAlpha})`
        : `rgba(113, 113, 122, ${linkAlpha})`

    ctx.lineWidth = isConnectedToFocus ? 1.2 : 0.75
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  // 3. Project Visible Nodes & Render Clean Flat Dots
  interface ProjectedNode {
    alpha: number
    isFocus: boolean
    isHighlighted: boolean
    isNeighbor: boolean
    n: SimNode
    r: number
    sx: number
    sy: number
  }

  const projectedNodes: ProjectedNode[] = []
  for (const n of nodes) {
    const isFocus = n.id === focusId
    const isNeighbor = !!focusSet && focusSet.has(n.id)
    const isHighlighted = isFocus || isNeighbor

    const targetAlpha = focusId ? (isHighlighted ? 1 : 0.22) : 1
    const alpha = fadeAlpha(fades.nodes, n.id, targetAlpha, isHighlighted)
    if (alpha < 0.005) continue

    const sx = projX(n.x)
    const sy = projY(n.y)
    const r = nodeRadius(n) * clamp(vp.k * 0.95, 0.75, 1.4)
    projectedNodes.push({ alpha, isFocus, isHighlighted, isNeighbor, n, r, sx, sy })
  }

  // Draw node bodies and halo effects
  for (const item of projectedNodes) {
    const { alpha, isFocus, isNeighbor, n, r, sx, sy } = item
    const catStyle = getCategoryStyle(n.category, n.kind)

    // Flat 2D Obsidian dot (no heavy bloom, clean solid color)
    ctx.fillStyle = rgba(catStyle.color, alpha)
    ctx.beginPath()
    ctx.arc(sx, sy, r, 0, Math.PI * 2)
    ctx.fill()

    // Highlight outline ring & animated focus ripple
    if (isFocus) {
      // Crisp white core ring
      ctx.strokeStyle = darkTheme ? '#ffffff' : '#09090b'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(sx, sy, r + 3, 0, Math.PI * 2)
      ctx.stroke()

      // Expanding animated pulse ring
      const pulseT = (performance.now() % 1800) / 1800
      const pulseR = r + 3 + pulseT * 14
      const pulseAlpha = (1 - pulseT) * 0.45
      ctx.strokeStyle = darkTheme
        ? `rgba(255, 255, 255, ${pulseAlpha})`
        : `rgba(9, 9, 11, ${pulseAlpha})`
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(sx, sy, pulseR, 0, Math.PI * 2)
      ctx.stroke()

      animating = true
    } else if (isNeighbor) {
      ctx.strokeStyle = darkTheme ? 'rgba(255, 255, 255, 0.5)' : 'rgba(9, 9, 11, 0.4)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(sx, sy, r + 2.5, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  // 4. Obsidian Anti-Collision Typography Engine
  // Geometry collision helpers
  const rectIntersectsCircle = (
    rx1: number,
    ry1: number,
    rx2: number,
    ry2: number,
    cx: number,
    cy: number,
    radius: number
  ): boolean => {
    const closestX = Math.max(rx1, Math.min(cx, rx2))
    const closestY = Math.max(ry1, Math.min(cy, ry2))
    const dx = cx - closestX
    const dy = cy - closestY
    return dx * dx + dy * dy < radius * radius
  }

  const rectsOverlap = (
    ax1: number,
    ay1: number,
    ax2: number,
    ay2: number,
    bx1: number,
    by1: number,
    bx2: number,
    by2: number,
    pad = 4
  ): boolean => {
    return !(ax2 + pad < bx1 || ax1 > bx2 + pad || ay2 + pad < by1 || ay1 > by2 + pad)
  }

  interface PlacedBox {
    x1: number
    x2: number
    y1: number
    y2: number
  }
  const placedBoxes: PlacedBox[] = []

  // Sort nodes for label placement priority:
  // 1. Focused node (highest priority)
  // 2. Direct neighbors of focus
  // 3. Pinned or major nodes (high use count)
  // 4. Other nodes
  const labelCandidates = [...projectedNodes].sort((a, b) => {
    if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1
    if (a.isNeighbor !== b.isNeighbor) return a.isNeighbor ? -1 : 1
    if ((a.n.pinned || false) !== (b.n.pinned || false)) return a.n.pinned ? -1 : 1
    return (b.n.useCount || 0) - (a.n.useCount || 0)
  })

  // Boundary constraints accounting for drawer
  const rightBoundary = focusId ? w - 380 : w - 16
  const leftBoundary = 16
  const topBoundary = 40
  const bottomBoundary = h - 16

  type Direction = 'bottom' | 'left' | 'right' | 'top'
  interface Cand {
    align: CanvasTextAlign
    baseline: CanvasTextBaseline
    dir: Direction
    drawX: number
    drawY: number
    x1: number
    x2: number
    y1: number
    y2: number
  }

  for (const item of labelCandidates) {
    const { alpha, isFocus, isNeighbor, n, r, sx, sy } = item
    const isMajor = n.pinned || n.useCount >= 30 || item.isHighlighted
    const showLabel = focusId ? (isFocus || isNeighbor) : (vp.k > 0.65 || isMajor)
    if (!showLabel) continue

    const labelText = n.label
    ctx.font = isFocus
      ? '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
      : isNeighbor
        ? '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
        : '400 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'

    const metrics = ctx.measureText(labelText)
    const textW = metrics.width
    const halfH = 7

    const cands: Record<Direction, Cand> = {
      right: {
        align: 'left',
        baseline: 'middle',
        dir: 'right',
        drawX: sx + r + 7,
        drawY: sy,
        x1: sx + r + 5,
        x2: sx + r + 7 + textW + 3,
        y1: sy - halfH,
        y2: sy + halfH
      },
      left: {
        align: 'right',
        baseline: 'middle',
        dir: 'left',
        drawX: sx - r - 7,
        drawY: sy,
        x1: sx - r - 7 - textW - 3,
        x2: sx - r - 5,
        y1: sy - halfH,
        y2: sy + halfH
      },
      bottom: {
        align: 'center',
        baseline: 'top',
        dir: 'bottom',
        drawX: sx,
        drawY: sy + r + 6,
        x1: sx - textW / 2 - 3,
        x2: sx + textW / 2 + 3,
        y1: sy + r + 4,
        y2: sy + r + 6 + 14
      },
      top: {
        align: 'center',
        baseline: 'bottom',
        dir: 'top',
        drawX: sx,
        drawY: sy - r - 6,
        x1: sx - textW / 2 - 3,
        x2: sx + textW / 2 + 3,
        y1: sy - r - 6 - 14,
        y2: sy - r - 4
      }
    }

    // Direction preference based on canvas position
    const dirOrder: Direction[] = sx > (rightBoundary - 140)
      ? ['left', 'bottom', 'top', 'right']
      : sx < (leftBoundary + 140)
        ? ['right', 'bottom', 'top', 'left']
        : ['right', 'left', 'bottom', 'top']

    let chosen: Cand | null = null

    for (const dir of dirOrder) {
      const cand = cands[dir]

      // 1. Boundary check
      if (
        cand.x1 < leftBoundary ||
        cand.x2 > rightBoundary ||
        cand.y1 < topBoundary ||
        cand.y2 > bottomBoundary
      ) {
        continue
      }

      // 2. Collision with OTHER nodes (with 6px safety padding)
      let collidesWithNode = false
      for (const other of projectedNodes) {
        if (other.n.id === n.id) continue
        if (rectIntersectsCircle(cand.x1, cand.y1, cand.x2, cand.y2, other.sx, other.sy, other.r + 6)) {
          collidesWithNode = true
          break
        }
      }
      if (collidesWithNode) continue

      // 3. Collision with previously placed labels
      let collidesWithLabel = false
      for (const placed of placedBoxes) {
        if (rectsOverlap(cand.x1, cand.y1, cand.x2, cand.y2, placed.x1, placed.y1, placed.x2, placed.y2, 4)) {
          collidesWithLabel = true
          break
        }
      }
      if (collidesWithLabel) continue

      chosen = cand
      break
    }

    // Focus or neighbor labels always render
    if (!chosen && (isFocus || isNeighbor)) {
      chosen = cands[dirOrder[0]]
    }

    if (chosen) {
      placedBoxes.push({ x1: chosen.x1, x2: chosen.x2, y1: chosen.y1, y2: chosen.y2 })

      ctx.save()
      ctx.textAlign = chosen.align
      ctx.textBaseline = chosen.baseline

      // Razor-sharp protective background knockout stroke
      ctx.strokeStyle = darkTheme ? '#18181b' : '#fafafa'
      ctx.lineWidth = 4
      ctx.lineJoin = 'round'
      ctx.miterLimit = 2
      ctx.strokeText(labelText, chosen.drawX, chosen.drawY)

      ctx.fillStyle = isFocus
        ? (darkTheme ? '#ffffff' : '#09090b')
        : isNeighbor
          ? (darkTheme ? '#f4f4f5' : '#18181b')
          : darkTheme
            ? `rgba(212, 212, 216, ${alpha * 0.85})`
            : `rgba(39, 39, 42, ${alpha * 0.85})`

      ctx.fillText(labelText, chosen.drawX, chosen.drawY)
      ctx.restore()
    }
  }

  return { animating, ringLabelRects }
}

export function drawScramble(_args: {
  ctx: CanvasRenderingContext2D
  dpr: number
  palette: Palette
  rings: Ring[]
  vp: Viewport
}): void {
  // Pure clean Obsidian canvas — no scramble or center noise
}
