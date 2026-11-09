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

  // 3. Obsidian Flat Circular Nodes
  for (const n of nodes) {
    const catStyle = getCategoryStyle(n.category, n.kind)
    const isFocus = n.id === focusId
    const isNeighbor = !!focusSet && focusSet.has(n.id)
    const isHighlighted = isFocus || isNeighbor

    const targetAlpha = focusId ? (isHighlighted ? 1 : 0.22) : 1
    const alpha = fadeAlpha(fades.nodes, n.id, targetAlpha, isHighlighted)
    if (alpha < 0.005) continue

    const sx = projX(n.x)
    const sy = projY(n.y)
    const r = nodeRadius(n) * clamp(vp.k * 0.95, 0.75, 1.4)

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

    // 4. Obsidian Pure Typography: Clean text rendered directly on canvas (NO pill boxes)
    const isMajor = n.pinned || n.useCount >= 30 || isHighlighted
    const showLabel = isFocus || isNeighbor || (!focusId && (vp.k > 0.65 || isMajor))
    if (showLabel) {
      const labelText = n.label
      ctx.font = isFocus
        ? '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
        : isNeighbor
          ? '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
          : '400 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'

      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'

      ctx.fillStyle = isFocus
        ? (darkTheme ? '#ffffff' : '#09090b')
        : isNeighbor
          ? (darkTheme ? '#f4f4f5' : '#18181b')
          : darkTheme
            ? `rgba(212, 212, 216, ${alpha * 0.85})`
            : `rgba(39, 39, 42, ${alpha * 0.85})`

      ctx.fillText(labelText, sx, sy + r + 4.5)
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
