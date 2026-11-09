import { getCategoryStyle, rgba } from './color'
import { clamp, nodeRadius, shapePath } from './geometry'
import { countLabel, metaBadges, nodeFooter, wrapText } from './text'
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

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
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

    // Highlight outline ring on focus or hover
    if (isFocus) {
      ctx.strokeStyle = darkTheme ? '#ffffff' : '#000000'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(sx, sy, r + 2.5, 0, Math.PI * 2)
      ctx.stroke()
    } else if (isNeighbor) {
      ctx.strokeStyle = darkTheme ? 'rgba(255, 255, 255, 0.4)' : 'rgba(0, 0, 0, 0.3)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(sx, sy, r + 2, 0, Math.PI * 2)
      ctx.stroke()
    }

    // 4. Obsidian Pure Typography: Clean text rendered directly on canvas (NO pill boxes)
    const isMajor = n.pinned || n.useCount >= 30 || isHighlighted
    const showLabel = (vp.k > 0.65 || isMajor) && !isFocus
    if (showLabel) {
      const labelText = n.label
      ctx.font = isHighlighted
        ? '500 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
        : '400 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'

      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'

      ctx.fillStyle = isHighlighted
        ? darkTheme
          ? '#ffffff'
          : '#09090b'
        : darkTheme
          ? `rgba(212, 212, 216, ${alpha * 0.85})`
          : `rgba(39, 39, 42, ${alpha * 0.85})`

      ctx.fillText(labelText, sx, sy + r + 4)
    }
  }

  // 5. Obsidian Minimalist Note Card (Only on focus/click, discreet and elegant)
  const tipNode = focusId ? byId.get(focusId) : null
  if (tipNode) {
    const tipCat = getCategoryStyle(tipNode.category, tipNode.kind)
    const titleText =
      tipNode.kind === 'memory'
        ? memById.get(tipNode.id)?.body.split('\n')[0]?.trim() || tipNode.label
        : tipNode.label

    const badges = metaBadges(tipNode)
    const use = countLabel(tipNode)
    const footer = nodeFooter(tipNode)

    ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    const titleLines = wrapText(ctx, titleText, 260)
    const titleW = Math.max(0, ...titleLines.map(l => ctx.measureText(l).width))

    const cardW = Math.max(220, titleW + 24)
    const cardH = 30 + titleLines.length * 16 + (footer ? 20 : 0)

    const tipSx = projX(tipNode.x)
    const tipSy = projY(tipNode.y)
    const nodeR = nodeRadius(tipNode) * vp.k
    const cardX = clamp(tipSx - cardW / 2, 16, Math.max(16, w - cardW - 16))
    const preferredY = tipSy - nodeR - cardH - 14
    const cardY = clamp(preferredY < 48 ? tipSy + nodeR + 22 : preferredY, 16, Math.max(16, h - cardH - 16))

    // Obsidian card: flat dark zinc with 1px hairline border
    ctx.fillStyle = darkTheme ? '#27272a' : '#ffffff'
    roundRect(ctx, cardX, cardY, cardW, cardH, 6)
    ctx.fill()

    ctx.strokeStyle = darkTheme ? '#3f3f46' : '#e4e4e7'
    ctx.lineWidth = 1
    ctx.stroke()

    // Category Dot + Label
    const curX = cardX + 12
    const badgeY = cardY + 14

    ctx.fillStyle = tipCat.hex
    ctx.beginPath()
    ctx.arc(curX + 3, badgeY - 1, 3, 0, Math.PI * 2)
    ctx.fill()

    ctx.font = '600 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillStyle = darkTheme ? '#e4e4e7' : '#27272a'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(tipCat.label, curX + 10, badgeY)

    if (use) {
      const useW = ctx.measureText(tipCat.label).width
      ctx.font = '400 9px ui-monospace, monospace'
      ctx.fillStyle = darkTheme ? '#a1a1aa' : '#71717a'
      ctx.fillText(`· ${use}`, curX + 14 + useW, badgeY)
    }

    // Title
    ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillStyle = darkTheme ? '#ffffff' : '#09090b'
    let titleY = cardY + 30
    for (const line of titleLines) {
      ctx.fillText(line, cardX + 12, titleY)
      titleY += 16
    }

    // Footer
    if (footer) {
      ctx.font = '400 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
      ctx.fillStyle = darkTheme ? '#a1a1aa' : '#71717a'
      ctx.fillText(footer, cardX + 12, cardY + cardH - 10)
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
