import { darken, getCategoryStyle, mixRgb, rgba } from './color'
import { WHITE } from './constants'
import { clamp, hash, nodeRadius, shapePath } from './geometry'
import { countLabel, metaBadges, nodeFooter, wrapText } from './text'
import type {
  FadeBuckets,
  MemoryCard,
  Palette,
  Rect,
  Rgb,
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

const STAR_COUNT = 90

interface AmbientStar {
  alpha: number
  radius: number
  x: number
  y: number
}

let _ambientStars: AmbientStar[] | null = null

function getAmbientStars(): AmbientStar[] {
  if (_ambientStars) {
    return _ambientStars
  }

  const stars: AmbientStar[] = []
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const rx = (hash(`star:x:${i}`) % 2000) / 2000 - 0.5
    const ry = (hash(`star:y:${i}`) % 2000) / 2000 - 0.5
    const radius = 0.6 + ((hash(`star:r:${i}`) % 100) / 100) * 1.2
    const alpha = 0.12 + ((hash(`star:a:${i}`) % 100) / 100) * 0.35
    stars.push({ alpha, radius, x: rx * 1400, y: ry * 1000 })
  }
  _ambientStars = stars
  return stars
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

    const rate = targetAlpha > prev ? 0.25 : 0.2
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

  // 1. Deep space backdrop with radial gradient
  const bgGrad = ctx.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, Math.max(w, h) * 0.75)
  if (darkTheme) {
    bgGrad.addColorStop(0, '#0f172a')
    bgGrad.addColorStop(0.45, '#090d16')
    bgGrad.addColorStop(1, '#05070a')
  } else {
    bgGrad.addColorStop(0, '#ffffff')
    bgGrad.addColorStop(0.5, '#f8fafc')
    bgGrad.addColorStop(1, '#f1f5f9')
  }
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, w, h)

  // 2. Cosmic ambient starry dust (depth parallax)
  if (darkTheme) {
    const stars = getAmbientStars()
    for (const star of stars) {
      const sx = projX(star.x * 0.4)
      const sy = projY(star.y * 0.4)
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue

      ctx.fillStyle = `rgba(226, 232, 240, ${star.alpha})`
      ctx.beginPath()
      ctx.arc(sx, sy, star.radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 3. Subtle ethereal constellation cluster glow boundaries
  const focusSet = focusId ? (adjacency.get(focusId) ?? new Set<string>()) : null

  // 4. Luminous Links / Filaments
  for (const link of links) {
    const s = typeof link.source === 'object' ? link.source : byId.get(String(link.source))
    const t = typeof link.target === 'object' ? link.target : byId.get(String(link.target))
    if (!s || !t) continue

    const sCat = getCategoryStyle(s.category, s.kind)
    const tCat = getCategoryStyle(t.category, t.kind)
    const key = `${s.id}->${t.id}`

    const isConnectedToFocus =
      !!focusId &&
      (s.id === focusId || t.id === focusId || (!!focusSet && focusSet.has(s.id) && focusSet.has(t.id)))

    const isHovered = key === hoverLink
    const targetAlpha = isConnectedToFocus ? 0.95 : isHovered ? 0.8 : focusId ? 0.08 : 0.22
    const linkAlpha = fadeAlpha(fades.links, key, targetAlpha, isConnectedToFocus)

    if (linkAlpha < 0.005) continue

    const x1 = projX(s.x)
    const y1 = projY(s.y)
    const x2 = projX(t.x)
    const y2 = projY(t.y)

    const linkGrad = ctx.createLinearGradient(x1, y1, x2, y2)
    linkGrad.addColorStop(0, rgba(sCat.color, linkAlpha))
    linkGrad.addColorStop(1, rgba(tCat.color, linkAlpha))

    ctx.strokeStyle = linkGrad
    ctx.lineWidth = isConnectedToFocus ? 2.2 : isHovered ? 1.8 : 1.2
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }

  // 5. Celestial Nodes with Multi-Layer Atmospheric Bloom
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
    const r = nodeRadius(n) * clamp(vp.k * 0.95, 0.7, 1.6)

    // A. Multi-layer Atmospheric Bloom / Aura
    const bloomRadius = r * (isHighlighted ? 3.4 : 2.5)
    const bloomGrad = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, bloomRadius)
    bloomGrad.addColorStop(0, isHighlighted ? catStyle.glow : rgba(catStyle.color, 0.4 * alpha))
    bloomGrad.addColorStop(0.5, rgba(catStyle.color, 0.15 * alpha))
    bloomGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')

    ctx.fillStyle = bloomGrad
    ctx.beginPath()
    ctx.arc(sx, sy, bloomRadius, 0, Math.PI * 2)
    ctx.fill()

    // B. Celestial Sphere Core
    if (n.kind === 'memory') {
      shapePath(ctx, 'diamond', sx, sy, r * 1.1)
      ctx.fillStyle = rgba(catStyle.color, alpha)
      ctx.fill()

      // Specular highlight on diamond
      shapePath(ctx, 'diamond', sx - r * 0.25, sy - r * 0.25, r * 0.45)
      ctx.fillStyle = `rgba(255, 255, 255, ${0.7 * alpha})`
      ctx.fill()
    } else {
      const orbGrad = ctx.createRadialGradient(
        sx - r * 0.35,
        sy - r * 0.35,
        r * 0.08,
        sx,
        sy,
        r
      )
      orbGrad.addColorStop(0, '#ffffff')
      orbGrad.addColorStop(0.28, rgba(mixRgb(catStyle.color, WHITE, 0.45), alpha))
      orbGrad.addColorStop(0.85, rgba(catStyle.color, alpha))
      orbGrad.addColorStop(1, rgba(darken(catStyle.color, 0.45), alpha))

      ctx.fillStyle = orbGrad
      ctx.beginPath()
      ctx.arc(sx, sy, r, 0, Math.PI * 2)
      ctx.fill()
    }

    // C. Glowing focus ring when selected / hovered
    if (isFocus) {
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2.0
      ctx.beginPath()
      ctx.arc(sx, sy, r + 4.5, 0, Math.PI * 2)
      ctx.stroke()
    } else if (isNeighbor) {
      ctx.strokeStyle = catStyle.glow
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(sx, sy, r + 3.5, 0, Math.PI * 2)
      ctx.stroke()
    }

    // D. Obsidian-Style Clean Node Label below the orb
    const isMajor = n.pinned || n.useCount >= 25 || isHighlighted
    const showLabel = vp.k > 0.65 || isMajor
    if (showLabel) {
      const labelText = n.label
      ctx.font = isHighlighted
        ? '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        : '500 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

      const textMetrics = ctx.measureText(labelText)
      const textW = textMetrics.width
      const pillW = textW + 12
      const pillH = 18
      const pillX = sx - pillW / 2
      const pillY = sy + r + 6

      // Label background pill with subtle glass border
      const pillAlpha = isHighlighted ? 0.95 : alpha * 0.75
      ctx.fillStyle = darkTheme
        ? `rgba(13, 17, 23, ${pillAlpha})`
        : `rgba(255, 255, 255, ${pillAlpha})`
      roundRect(ctx, pillX, pillY, pillW, pillH, 5)
      ctx.fill()

      ctx.strokeStyle = isHighlighted
        ? catStyle.glow
        : darkTheme
          ? `rgba(255, 255, 255, ${0.12 * alpha})`
          : `rgba(0, 0, 0, ${0.08 * alpha})`
      ctx.lineWidth = 1
      ctx.stroke()

      // Label Text
      ctx.fillStyle = isHighlighted
        ? '#ffffff'
        : darkTheme
          ? `rgba(226, 232, 240, ${alpha * 0.9})`
          : `rgba(30, 41, 59, ${alpha * 0.9})`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(labelText, sx, pillY + pillH / 2)
    }
  }

  // 6. Obsidian-Style Translucent Liquid Glass Inspection Card (When a node is focused)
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

    ctx.font = '600 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    const titleLines = wrapText(ctx, titleText, 320)
    const titleW = Math.max(0, ...titleLines.map(l => ctx.measureText(l).width))

    const cardW = Math.max(260, titleW + 28)
    const cardH = 34 + titleLines.length * 18 + (footer ? 24 : 0)

    const tipSx = projX(tipNode.x)
    const tipSy = projY(tipNode.y)
    const nodeR = nodeRadius(tipNode) * vp.k
    const cardX = clamp(tipSx - cardW / 2, 16, Math.max(16, w - cardW - 16))
    const cardY = clamp(tipSy - nodeR - cardH - 12, 16, Math.max(16, h - cardH - 16))

    // Card background: deep obsidian frosted glass
    ctx.fillStyle = darkTheme ? 'rgba(11, 15, 22, 0.94)' : 'rgba(255, 255, 255, 0.96)'
    roundRect(ctx, cardX, cardY, cardW, cardH, 9)
    ctx.fill()

    // Card border with category glow
    ctx.strokeStyle = tipCat.border
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Top Category Badge & Uses Pill
    let curX = cardX + 14
    const badgeY = cardY + 16

    // Category Dot + Text
    ctx.fillStyle = tipCat.hex
    ctx.beginPath()
    ctx.arc(curX + 4, badgeY - 1, 3.5, 0, Math.PI * 2)
    ctx.fill()

    ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(tipCat.label.toUpperCase(), curX + 12, badgeY)
    curX += ctx.measureText(tipCat.label.toUpperCase()).width + 24

    // Meta Badges
    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, monospace'
    ctx.fillStyle = darkTheme ? 'rgba(148, 163, 184, 0.9)' : 'rgba(100, 116, 139, 0.9)'
    for (const badge of badges) {
      ctx.fillText(badge, curX, badgeY)
      curX += ctx.measureText(badge).width + 10
    }

    if (use) {
      ctx.fillStyle = '#10b981'
      ctx.fillText(use, curX, badgeY)
    }

    // Card Title
    ctx.font = '600 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillStyle = darkTheme ? '#ffffff' : '#0f172a'
    let titleY = cardY + 34
    for (const line of titleLines) {
      ctx.fillText(line, cardX + 14, titleY)
      titleY += 18
    }

    // Card Footer (interconnected links)
    if (footer) {
      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
      ctx.fillStyle = darkTheme ? 'rgba(148, 163, 184, 0.8)' : 'rgba(100, 116, 139, 0.8)'
      ctx.fillText(footer, cardX + 14, cardY + cardH - 12)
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
  // Empty center scramble replaced with clean cosmic space
}
