import { darken, luminance, mixRgb, rgba } from './color'
import {
  LIT_BAND_ALPHA,
  NODE_SHAPE,
  ORB_DARKEN,
  RING_INNER,
  RING_PARAMS,
  TILT,
  WHITE,
  WHITEISH_SHEEN
} from './constants'
import { clamp, fitScale, nodeRadius, recencyInk, shapePath } from './geometry'
import { countLabel, ellipsize, metaBadges, nodeFooter, wrapText } from './text'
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

const calculateSmoothstep = (value: number): number => {
  const bounded = value < 0 ? 0 : value > 1 ? 1 : value
  return bounded * bounded * (3 - 2 * bounded)
}

const WARP_ORIGIN_RATIO = 0.32

const calculateWarpCurve = (progress: number): number => {
  const bounded = progress < 0 ? 0 : progress > 1 ? 1 : progress
  return bounded >= 1 ? 1 : 1 - 2 ** (-9 * bounded)
}

const RING_TRANSITION_RATES = { down: 0.055, up: 0.032 } as const
const NODE_TRANSITION_RATES = { down: 0.11, up: 0.075 } as const

const MATRIX_SCRAMBLE_GLYPHS = 'ﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾜﾝｦｱｳｴｵｶｷｹｺｻｼｽｾﾀﾁﾂﾃﾅﾆﾇﾈ0123456789:.=*+<>Ξ╳'

const SPRITE_REFERENCE_RADIUS = 96
const offscreenOrbCache = new Map<string, HTMLCanvasElement>()

function acquireSphereSprite(tint: Rgb, coreLuminance: number, shadowDarken: number): HTMLCanvasElement {
  const cacheKey = `${tint.r},${tint.g},${tint.b}|${coreLuminance}|${shadowDarken}`
  const existing = offscreenOrbCache.get(cacheKey)
  if (existing) {
    return existing
  }

  const radius = SPRITE_REFERENCE_RADIUS
  const padding = Math.ceil(radius * 0.15) + 1
  const diameter = (radius + padding) * 2
  const centerCoord = radius + padding

  const canvas = document.createElement('canvas')
  canvas.width = diameter
  canvas.height = diameter
  const ctx2d = canvas.getContext('2d')

  if (!ctx2d) {
    return canvas
  }

  const maxVal = Math.max(tint.r, tint.g, tint.b)
  const minVal = Math.min(tint.r, tint.g, tint.b)
  const chroma = maxVal ? (maxVal - minVal) / maxVal : 0
  const whitenessFactor = clamp((luminance(tint.r, tint.g, tint.b) - 0.7) / 0.3, 0, 1) * (1 - chroma)
  const effectiveSheen = coreLuminance + (WHITEISH_SHEEN - coreLuminance) * whitenessFactor
  const highlightRgb = mixRgb(tint, WHITE, 0.7 * effectiveSheen)
  const bodyRgb = darken(tint, shadowDarken * (1 - whitenessFactor))

  const gradient = ctx2d.createRadialGradient(
    centerCoord - radius * 0.35,
    centerCoord - radius * 0.4,
    radius * 0.05,
    centerCoord,
    centerCoord,
    radius * 1.15
  )
  gradient.addColorStop(0, rgba(highlightRgb, 1))
  gradient.addColorStop(0.5, rgba(bodyRgb, 1))
  gradient.addColorStop(1, rgba(bodyRgb, 0.85))

  ctx2d.fillStyle = gradient
  ctx2d.beginPath()
  ctx2d.arc(centerCoord, centerCoord, radius, 0, Math.PI * 2)
  ctx2d.fill()

  offscreenOrbCache.set(cacheKey, canvas)
  return canvas
}

function renderSphereOrb(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  tint: Rgb,
  coreLuminance: number,
  shadowDarken: number
): void {
  const sprite = acquireSphereSprite(tint, coreLuminance, shadowDarken)
  const scaling = radius / SPRITE_REFERENCE_RADIUS
  const finalSize = sprite.width * scaling
  ctx.drawImage(sprite, centerX - finalSize / 2, centerY - finalSize / 2, finalSize, finalSize)
}

const checkBoundingIntersection = (rectA: Rect, rectB: Rect): boolean =>
  rectA.x < rectB.x + rectB.w &&
  rectA.x + rectA.w > rectB.x &&
  rectA.y < rectB.y + rectB.h &&
  rectA.y + rectA.h > rectB.y

export function drawScene(scene: Scene): DrawResult {
  const {
    adjacency,
    byId,
    ctx,
    dpr,
    fades,
    focusId,
    hoverId,
    hoverLink,
    hoverRing,
    links,
    memById,
    nodes,
    palette,
    reveal,
    rings,
    selectedRing,
    size,
    snapMotion = false,
    vp
  } = scene

  const isRecencyRevealed = (rec: number) => rec <= reveal + 1e-3
  let maxRevealedRecency = 0

  for (const node of nodes) {
    if (node.rec <= reveal + 1e-3 && node.rec > maxRevealedRecency) {
      maxRevealedRecency = node.rec
    }
  }

  const computeEffectiveRecency = (rec: number) =>
    maxRevealedRecency > 0 ? clamp(rec / maxRevealedRecency, 0, 1) : 1

  const { h, w } = size
  const { bandInk, base, bg, c, chipBg, darkTheme, inkInv, memoryInk, skillInk } = palette
  const { bandAlpha, lightSize, ringAlpha, sheen } = RING_PARAMS[darkTheme ? 'dark' : 'light']

  let hasPendingAnimations = false
  const ringLabelRects: RingLabelRect[] = []

  const computeFadedAlpha = (
    bucket: Map<string, number>,
    identifier: string,
    targetValue: number,
    immediateSnap = false,
    lerpRates?: { down: number; up: number }
  ): number => {
    const clampedTarget = clamp(targetValue, 0, 1)
    const storedValue = bucket.get(identifier)

    if (snapMotion || storedValue == null || (immediateSnap && clampedTarget > storedValue)) {
      bucket.set(identifier, clampedTarget)
      return clampedTarget
    }

    const rateUp = lerpRates?.up ?? 0.22
    const rateDown = lerpRates?.down ?? 0.32
    const chosenRate = clampedTarget > storedValue ? rateUp : rateDown
    const nextValue = storedValue + (clampedTarget - storedValue) * chosenRate

    if (Math.abs(nextValue - clampedTarget) < 0.01) {
      bucket.set(identifier, clampedTarget)
      return clampedTarget
    }

    hasPendingAnimations = true
    bucket.set(identifier, nextValue)
    return nextValue
  }

  const formatBaseShade = (alpha: number) => `rgba(${base.r},${base.g},${base.b},${alpha})`
  const projectWorldX = (wx: number) => wx * vp.k + vp.x
  const projectWorldY = (wy: number) => wy * vp.k * TILT + vp.y
  const baselineFitScale = fitScale(w, h, rings)

  const activeFocusAdjacency = focusId ? (adjacency.get(focusId) ?? new Set<string>()) : null
  const activeRingIndex = selectedRing
  const targetRing = activeRingIndex != null ? (rings[activeRingIndex] ?? null) : null
  const ringLowerRatio = targetRing && activeRingIndex != null ? (rings[activeRingIndex - 1]?.ratio ?? 0) - 1e-3 : 0
  const ringUpperRatio = targetRing ? targetRing.ratio + 1e-3 : 1

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.globalAlpha = 1

  ctx.setTransform(vp.k * dpr, 0, 0, vp.k * TILT * dpr, vp.x * dpr, vp.y * dpr)

  const illuminatedRingIdx = hoverRing ?? activeRingIndex

  const isRingRevealed = (idx: number): boolean => {
    const prevThreshold = rings[idx - 1]?.ratio ?? 0
    return idx === 0 || (prevThreshold <= 0 ? reveal > 1e-3 : reveal + 1e-3 >= prevThreshold)
  }

  const ringAppearanceProgress = rings.map((_, i) =>
    calculateSmoothstep(
      computeFadedAlpha(fades.appear, `ring:${i}`, isRingRevealed(i) ? 1 : 0, false, RING_TRANSITION_RATES)
    )
  )

  const dynamicRingRadii = rings.map((rg, i) => {
    const originRadius = isRingRevealed(i) ? (rings[i - 1]?.r ?? rg.r) : RING_INNER
    return originRadius + (rg.r - originRadius) * (ringAppearanceProgress[i] ?? 1)
  })

  const ringVisibilityFactors = ringAppearanceProgress.map(progress => clamp(progress / 0.55, 0, 1))

  if (bandAlpha > 0 || illuminatedRingIdx != null) {
    for (let i = 0; i < rings.length - 1; i += 1) {
      const isHighlightedBand = illuminatedRingIdx != null && i + 1 === illuminatedRingIdx

      if (!isHighlightedBand && bandAlpha <= 0) {
        continue
      }

      if ((ringAppearanceProgress[i + 1] ?? 1) <= 0.01) {
        continue
      }

      const innerRadius = dynamicRingRadii[i] ?? 0
      const outerRadius = dynamicRingRadii[i + 1] ?? 0

      if (isHighlightedBand) {
        ctx.fillStyle = rgba(bandInk, LIT_BAND_ALPHA)
      } else {
        const ringGradient = ctx.createRadialGradient(0, 0, innerRadius, 0, 0, outerRadius)

        if (darkTheme) {
          ringGradient.addColorStop(0, rgba(bandInk, 0))
          ringGradient.addColorStop(clamp(1 - lightSize, 0.01, 0.99), rgba(bandInk, 0))
          ringGradient.addColorStop(1, rgba(bandInk, bandAlpha))
        } else {
          ringGradient.addColorStop(0, rgba(bandInk, bandAlpha))
          ringGradient.addColorStop(clamp(lightSize, 0.01, 0.99), rgba(bandInk, 0))
          ringGradient.addColorStop(1, rgba(bandInk, 0))
        }

        ctx.fillStyle = ringGradient
      }

      ctx.beginPath()
      ctx.arc(0, 0, outerRadius, 0, Math.PI * 2)
      ctx.arc(0, 0, innerRadius, 0, Math.PI * 2, true)
      ctx.fill()
    }
  }

  ctx.lineWidth = c.ringWidth / vp.k
  ctx.setLineDash(c.ringDashed ? [c.ringDash / vp.k, c.ringDash / vp.k] : [])
  rings.forEach((rg, i) => {
    const isEmphasized = activeRingIndex != null && (i === activeRingIndex || i === activeRingIndex - 1)
    const targetAlpha = isEmphasized ? clamp(LIT_BAND_ALPHA * 2, 0, 1) : ringAlpha
    const coreFadeAlpha = i === 0 ? clamp(reveal / 0.08, 0, 1) : 1
    const currentRingAlpha =
      computeFadedAlpha(fades.rings, String(i), targetAlpha, isEmphasized) *
      (ringVisibilityFactors[i] ?? 1) *
      coreFadeAlpha

    if (currentRingAlpha < 0.004) {
      return
    }

    ctx.strokeStyle = formatBaseShade(currentRingAlpha)
    ctx.beginPath()
    ctx.arc(0, 0, dynamicRingRadii[i] ?? rg.r, 0, Math.PI * 2)
    ctx.stroke()
  })
  ctx.setLineDash([])

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const activeFocusNode = focusId ? (byId.get(focusId) ?? null) : null
  const focusClearanceRadius = activeFocusNode ? nodeRadius(activeFocusNode) * baselineFitScale + 4 : 0

  for (const connection of links) {
    const sourceNode = typeof connection.source === 'object' ? connection.source : byId.get(String(connection.source))
    const targetNode = typeof connection.target === 'object' ? connection.target : byId.get(String(connection.target))

    if (!sourceNode || !targetNode) {
      continue
    }

    const isLinkVisible = isRecencyRevealed(sourceNode.rec) && isRecencyRevealed(targetNode.rec)
    const isLinkFocused =
      isLinkVisible &&
      !!focusId &&
      (sourceNode.id === focusId ||
        targetNode.id === focusId ||
        (!!activeFocusAdjacency && activeFocusAdjacency.has(sourceNode.id) && activeFocusAdjacency.has(targetNode.id)))

    let startX = projectWorldX(sourceNode.x)
    let startY = projectWorldY(sourceNode.y)
    let endX = projectWorldX(targetNode.x)
    let endY = projectWorldY(targetNode.y)

    if (sourceNode.id === focusId) {
      const distance = Math.hypot(endX - startX, endY - startY) || 1
      startX += ((endX - startX) / distance) * focusClearanceRadius
      startY += ((endY - startY) / distance) * focusClearanceRadius
    }

    if (targetNode.id === focusId) {
      const distance = Math.hypot(startX - endX, startY - endY) || 1
      endX += ((startX - endX) / distance) * focusClearanceRadius
      endY += ((startY - endY) / distance) * focusClearanceRadius
    }

    const routeKey = `${sourceNode.id}->${targetNode.id}`
    const ambientLuminance = recencyInk(computeEffectiveRecency((sourceNode.rec + targetNode.rec) / 2)) * c.lineAlpha

    const targetOpacity = !isLinkVisible
      ? 0
      : isLinkFocused
        ? 1
        : routeKey === hoverLink
          ? clamp(ambientLuminance * 2, 0, 0.7)
          : focusId || targetRing
            ? 0.025
            : ambientLuminance

    const resolvedAlpha = computeFadedAlpha(fades.links, routeKey, targetOpacity, isLinkFocused)
    if (resolvedAlpha < 0.004) {
      continue
    }

    ctx.strokeStyle = formatBaseShade(resolvedAlpha)
    ctx.setLineDash(isLinkFocused || !c.lineDashed ? [] : [c.lineDash, c.lineDash])
    ctx.lineWidth = isLinkFocused ? 1.5 : c.lineWidth
    ctx.beginPath()
    ctx.moveTo(startX, startY)
    ctx.lineTo(endX, endY)
    ctx.stroke()
  }

  ctx.setLineDash([])

  const revealedRingIndices = new Set<number>()

  for (const item of nodes) {
    const isTerritoryReady = (ringAppearanceProgress[item.outerRingIndex] ?? 1) >= 0.5
    const isVisibleNode = isRecencyRevealed(item.rec) && isTerritoryReady

    if (isVisibleNode) {
      revealedRingIndices.add(item.outerRingIndex)
    }

    const isPrimaryFocus = isVisibleNode && item.id === focusId
    const isNeighborFocus = isVisibleNode && !!activeFocusAdjacency && activeFocusAdjacency.has(item.id)
    const isWithinSelectedRing = !!targetRing && item.rec >= ringLowerRatio && item.rec < ringUpperRatio
    const isHighPriorityNode = isPrimaryFocus || isNeighborFocus
    const effectiveRec = computeEffectiveRecency(item.rec)
    const visualScale = isHighPriorityNode || isWithinSelectedRing ? 1 : 0.34 + Math.min(1, effectiveRec / 0.4) * 0.66
    const calculatedRadius = nodeRadius(item) * baselineFitScale * visualScale

    const targetNodeAlpha = isHighPriorityNode
      ? 1
      : targetRing
        ? isWithinSelectedRing
          ? focusId
            ? 0.55
            : 1
          : 0.16
        : focusId
          ? 0.16
          : recencyInk(effectiveRec)

    const currentAlpha = computeFadedAlpha(
      fades.nodes,
      item.id,
      isVisibleNode ? targetNodeAlpha : 0,
      isHighPriorityNode || isWithinSelectedRing
    )

    const rawBirthProgress = computeFadedAlpha(
      fades.appear,
      item.id,
      isVisibleNode ? 1 : 0,
      isHighPriorityNode || isWithinSelectedRing,
      NODE_TRANSITION_RATES
    )
    const smoothedBirth = calculateSmoothstep(rawBirthProgress)
    const compositeVisibility = currentAlpha * smoothedBirth

    if (compositeVisibility < 0.004) {
      continue
    }

    const positionOffsetScale = WARP_ORIGIN_RATIO + (1 - WARP_ORIGIN_RATIO) * calculateWarpCurve(rawBirthProgress)
    const renderX = projectWorldX(item.x * positionOffsetScale)
    const renderY = projectWorldY(item.y * positionOffsetScale)

    ctx.globalAlpha = compositeVisibility
    const resolvedTint = isHighPriorityNode ? base : item.kind === 'memory' ? memoryInk : skillInk
    const itemShape = NODE_SHAPE[item.kind]

    if (itemShape === 'circle') {
      renderSphereOrb(ctx, renderX, renderY, calculatedRadius, resolvedTint, sheen, isHighPriorityNode ? 0 : ORB_DARKEN)
    } else {
      shapePath(ctx, itemShape, renderX, renderY, calculatedRadius)
      ctx.fillStyle = rgba(resolvedTint, 1)
      ctx.fill()
    }

    if (isPrimaryFocus) {
      ctx.globalAlpha = 1
      ctx.strokeStyle = rgba(resolvedTint, 1)
      ctx.lineWidth = 1.4
      shapePath(ctx, itemShape, renderX, renderY, calculatedRadius + 4)
      ctx.stroke()
    }
  }

  ctx.globalAlpha = 1
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  ctx.font = '10px ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  const LABEL_VERTICAL_MIN_GAP = 15
  let previousLabelYCoordinate = Number.POSITIVE_INFINITY

  rings.forEach((rg, index) => {
    if (!rg.label || !revealedRingIndices.has(index)) {
      return
    }

    const labelCenterX = projectWorldX(0)
    const labelCenterY = projectWorldY(-(dynamicRingRadii[index] ?? rg.r))

    if (
      labelCenterY < 8 ||
      labelCenterY > h - 8 ||
      previousLabelYCoordinate - labelCenterY < LABEL_VERTICAL_MIN_GAP
    ) {
      return
    }

    previousLabelYCoordinate = labelCenterY
    const textMeasurementWidth = ctx.measureText(rg.label).width
    const boxContainerWidth = textMeasurementWidth + 6
    const isCurrentActiveDate = activeRingIndex === index || hoverRing === index
    const isUnfocusedDate = (focusId != null || activeRingIndex != null) && !isCurrentActiveDate
    const dateOpacityTarget = isUnfocusedDate ? 0.33 : 1
    const resolvedLabelAlpha =
      computeFadedAlpha(fades.labels, String(index), dateOpacityTarget, isCurrentActiveDate) *
      (ringVisibilityFactors[index] ?? 1)

    if (resolvedLabelAlpha < 0.01) {
      return
    }

    ctx.globalAlpha = resolvedLabelAlpha
    ctx.fillStyle = rgba(bg, 1)
    ctx.fillRect(labelCenterX - boxContainerWidth / 2, labelCenterY - 6, boxContainerWidth, 13)
    ctx.fillStyle = formatBaseShade(isCurrentActiveDate ? 1 : 0.2)
    ctx.fillText(rg.label, labelCenterX, labelCenterY + 3)
    ctx.globalAlpha = 1

    ringLabelRects.push({
      h: 18,
      i: index,
      w: boxContainerWidth + 6,
      x: labelCenterX - boxContainerWidth / 2 - 3,
      y: labelCenterY - 10
    })
  })

  const focusedTooltipCandidate = focusId ? byId.get(focusId) : null
  const activeTooltipNode =
    focusedTooltipCandidate && isRecencyRevealed(focusedTooltipCandidate.rec)
      ? focusedTooltipCandidate
      : null
  let activeTooltipBounds: Rect | null = null

  if (activeTooltipNode) {
    const PADDING_HORIZONTAL = 6
    const PADDING_VERTICAL = 4
    const BADGE_ROW_HEIGHT = 14
    const INTER_ROW_SPACING = 3
    const TITLE_LINE_HEIGHT = 16
    const META_ITEM_GAP = 8
    const FONT_BADGE = '9px ui-sans-serif, system-ui, sans-serif'
    const FONT_MONOSPACE = '9px ui-monospace, SFMono-Regular, Menlo, monospace'
    const FONT_TITLE_HEADING = '600 11px ui-sans-serif, system-ui, sans-serif'
    const FONT_FOOTER_NOTE = '9px ui-sans-serif, system-ui, sans-serif'
    const FOOTER_LINE_HEIGHT = 13

    const pickBadgeFont = (idx: number) => (idx === 0 ? FONT_BADGE : FONT_MONOSPACE)
    const badgeLabels = metaBadges(activeTooltipNode)
    const usageMetricText = countLabel(activeTooltipNode)
    const tooltipTitleString =
      activeTooltipNode.kind === 'memory'
        ? memById.get(activeTooltipNode.id)?.body.split('\n')[0]?.trim() || activeTooltipNode.label
        : activeTooltipNode.label

    const badgeWidthList = badgeLabels.map((text, i) => {
      ctx.font = pickBadgeFont(i)
      return ctx.measureText(text).width
    })

    const badgesCombinedWidth =
      badgeWidthList.reduce((acc, current) => acc + current, 0) +
      META_ITEM_GAP * Math.max(0, badgeLabels.length - 1)

    ctx.font = FONT_MONOSPACE
    const usageWidth = usageMetricText ? ctx.measureText(usageMetricText).width : 0
    const metadataTotalWidth = badgesCombinedWidth + (usageMetricText ? META_ITEM_GAP + usageWidth : 0)

    ctx.font = FONT_TITLE_HEADING
    const allowedTitleWidth = Math.min(380, w - 16) - PADDING_HORIZONTAL * 2
    const wrappedTitleLines = wrapText(ctx, tooltipTitleString, allowedTitleWidth)
    const widestTitleLineWidth = Math.max(0, ...wrappedTitleLines.map(line => ctx.measureText(line).width))
    const titleBoxWidth = widestTitleLineWidth + PADDING_HORIZONTAL * 2
    const titleBoxHeight = wrappedTitleLines.length * TITLE_LINE_HEIGHT + PADDING_VERTICAL * 2

    const footerDetailText = nodeFooter(activeTooltipNode)
    ctx.font = FONT_FOOTER_NOTE
    const footerWidth = footerDetailText ? ctx.measureText(footerDetailText).width : 0

    const tooltipAggregateWidth = Math.max(metadataTotalWidth, footerWidth, titleBoxWidth)
    const tooltipAggregateHeight =
      BADGE_ROW_HEIGHT +
      INTER_ROW_SPACING +
      titleBoxHeight +
      (footerDetailText ? INTER_ROW_SPACING + FOOTER_LINE_HEIGHT : 0)

    const tooltipAnchorX = clamp(
      projectWorldX(activeTooltipNode.x) - tooltipAggregateWidth / 2,
      4,
      Math.max(4, w - tooltipAggregateWidth - 4)
    )
    const tooltipAnchorY = clamp(
      projectWorldY(activeTooltipNode.y) -
        (nodeRadius(activeTooltipNode) * baselineFitScale + 8) -
        tooltipAggregateHeight,
      4,
      Math.max(4, h - tooltipAggregateHeight - 4)
    )

    activeTooltipBounds = {
      h: tooltipAggregateHeight,
      w: tooltipAggregateWidth,
      x: tooltipAnchorX,
      y: tooltipAnchorY
    }

    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const badgesVerticalCenter = tooltipAnchorY + BADGE_ROW_HEIGHT / 2

    ctx.fillStyle = formatBaseShade(0.7)
    let currentXPosition = tooltipAnchorX
    badgeLabels.forEach((badgeText, idx) => {
      ctx.font = pickBadgeFont(idx)
      ctx.fillText(badgeText, currentXPosition, badgesVerticalCenter)
      currentXPosition += badgeWidthList[idx] + META_ITEM_GAP
    })

    if (usageMetricText) {
      ctx.font = FONT_MONOSPACE
      ctx.fillStyle = formatBaseShade(0.5)
      ctx.fillText(usageMetricText, currentXPosition, badgesVerticalCenter)
    }

    const titleContainerTop = tooltipAnchorY + BADGE_ROW_HEIGHT + INTER_ROW_SPACING
    ctx.fillStyle = formatBaseShade(1)
    ctx.fillRect(tooltipAnchorX, titleContainerTop, titleBoxWidth, titleBoxHeight)
    ctx.font = FONT_TITLE_HEADING
    ctx.fillStyle = inkInv
    wrappedTitleLines.forEach((lineText, idx) => {
      ctx.fillText(
        lineText,
        tooltipAnchorX + PADDING_HORIZONTAL,
        titleContainerTop + PADDING_VERTICAL + TITLE_LINE_HEIGHT * idx + TITLE_LINE_HEIGHT / 2
      )
    })

    if (footerDetailText) {
      ctx.font = FONT_FOOTER_NOTE
      ctx.fillStyle = formatBaseShade(0.45)
      ctx.fillText(
        footerDetailText,
        tooltipAnchorX,
        titleContainerTop + titleBoxHeight + INTER_ROW_SPACING + FOOTER_LINE_HEIGHT / 2
      )
    }

    ctx.textBaseline = 'alphabetic'
  }

  ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  const LABEL_EDGE_MARGIN = 6
  const NEIGHBOR_LABEL_HEIGHT = 15
  const occupiedObstacles: Rect[] = ringLabelRects.map(r => ({ h: r.h, w: r.w, x: r.x, y: r.y }))

  if (activeTooltipBounds) {
    occupiedObstacles.push(activeTooltipBounds)
  }

  for (const neighborId of activeFocusAdjacency ?? []) {
    if (neighborId === hoverId) {
      continue
    }

    const neighborNode = byId.get(neighborId)
    if (!neighborNode || !isRecencyRevealed(neighborNode.rec)) {
      continue
    }

    const formattedLabel = ellipsize(ctx, neighborNode.label, Math.min(180, w * 0.32))
    const badgeTotalWidth = ctx.measureText(formattedLabel).width + 8
    const labelX = clamp(
      projectWorldX(neighborNode.x) - badgeTotalWidth / 2,
      LABEL_EDGE_MARGIN,
      Math.max(LABEL_EDGE_MARGIN, w - badgeTotalWidth - LABEL_EDGE_MARGIN)
    )
    const baseTargetY =
      projectWorldY(neighborNode.y) -
      (nodeRadius(neighborNode) * baselineFitScale + 7) -
      NEIGHBOR_LABEL_HEIGHT +
      4
    const clampYPos = (yVal: number) =>
      clamp(yVal, LABEL_EDGE_MARGIN, Math.max(LABEL_EDGE_MARGIN, h - NEIGHBOR_LABEL_HEIGHT - LABEL_EDGE_MARGIN))
    const offsetStride = NEIGHBOR_LABEL_HEIGHT + 3
    let selectedYCoord: number | null = null

    for (let iteration = 0; iteration <= 7 && selectedYCoord == null; iteration += 1) {
      const stepCandidates = iteration === 0 ? [0] : [-iteration * offsetStride, iteration * offsetStride]
      for (const deltaY of stepCandidates) {
        const testCandidate: Rect = {
          h: NEIGHBOR_LABEL_HEIGHT,
          w: badgeTotalWidth,
          x: labelX,
          y: clampYPos(baseTargetY + deltaY)
        }

        if (!occupiedObstacles.some(obstacle => checkBoundingIntersection(testCandidate, obstacle))) {
          selectedYCoord = testCandidate.y
          break
        }
      }
    }

    if (selectedYCoord == null) {
      continue
    }

    occupiedObstacles.push({ h: NEIGHBOR_LABEL_HEIGHT, w: badgeTotalWidth, x: labelX, y: selectedYCoord })
    ctx.fillStyle = chipBg
    ctx.fillRect(labelX, selectedYCoord, badgeTotalWidth, NEIGHBOR_LABEL_HEIGHT)
    ctx.fillStyle = formatBaseShade(0.85)
    ctx.fillText(formattedLabel, labelX + badgeTotalWidth / 2, selectedYCoord + 11)
  }

  return { animating: hasPendingAnimations, ringLabelRects }
}

const SCRAMBLE_FIELD_RADIUS_CELLS = 6
const SCRAMBLE_MIN_PIXEL_SIZE = 5
const SCRAMBLE_MAX_PIXEL_SIZE = 13

export function drawScramble({
  ctx,
  dpr,
  palette,
  rings,
  vp
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly dpr: number
  readonly palette: Palette
  readonly rings: readonly Ring[]
  readonly vp: Viewport
}): void {
  const { bg, darkTheme, primary } = palette
  const projectX = (wx: number) => wx * vp.k + vp.x
  const projectY = (wy: number) => wy * vp.k * TILT + vp.y

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const centerOriginX = projectX(0)
  const centerOriginY = projectY(0)
  const coreHorizontalRadius = (rings[0]?.r ?? RING_INNER) * vp.k * 1.25

  if (coreHorizontalRadius <= 0) {
    return
  }

  const backdropWashRadius = coreHorizontalRadius * 1.15
  ctx.save()
  ctx.translate(centerOriginX, centerOriginY)
  ctx.scale(1, TILT)

  const radialBackdrop = ctx.createRadialGradient(0, 0, 0, 0, 0, backdropWashRadius)
  radialBackdrop.addColorStop(0, rgba(bg, darkTheme ? 0.9 : 0.93))
  radialBackdrop.addColorStop(0.62, rgba(bg, darkTheme ? 0.84 : 0.88))
  radialBackdrop.addColorStop(1, rgba(bg, 0))

  ctx.fillStyle = radialBackdrop
  ctx.beginPath()
  ctx.arc(0, 0, backdropWashRadius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const dynamicCellDimension = clamp(
    coreHorizontalRadius / SCRAMBLE_FIELD_RADIUS_CELLS,
    SCRAMBLE_MIN_PIXEL_SIZE,
    SCRAMBLE_MAX_PIXEL_SIZE
  )
  const coreVerticalExtent = coreHorizontalRadius * TILT
  const halfRowCount = Math.max(3, Math.round(coreHorizontalRadius / dynamicCellDimension))
  const clockTimestampMs = performance.now()
  const elapsedSeconds = clockTimestampMs / 1000

  ctx.save()
  ctx.font = `${dynamicCellDimension}px "JetBrains Mono", "Hiragino Sans", "Noto Sans JP", ui-monospace, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let rowIndex = -halfRowCount; rowIndex <= halfRowCount; rowIndex += 1) {
    const rowRandomSeed = (rowIndex * 19349663) >>> 0 || 1
    const driftDirection = rowRandomSeed & 1 ? 1 : -1
    const rowVelocity = 8 + (rowRandomSeed % 16)
    const horizontalScrollShift = elapsedSeconds * rowVelocity * driftDirection
    const normalizedYPosition = (rowIndex * dynamicCellDimension) / coreVerticalExtent
    const latitudeAttenuation = 1 - 0.5 * Math.min(1, Math.abs(normalizedYPosition))

    const colIndexMin = Math.floor((-coreHorizontalRadius - horizontalScrollShift) / dynamicCellDimension) - 1
    const colIndexMax = Math.ceil((coreHorizontalRadius - horizontalScrollShift) / dynamicCellDimension) + 1

    for (let colIndex = colIndexMin; colIndex <= colIndexMax; colIndex += 1) {
      const cellScreenX = colIndex * dynamicCellDimension + horizontalScrollShift
      const normalizedXPosition = cellScreenX / coreHorizontalRadius
      const distanceSquared =
        normalizedXPosition * normalizedXPosition + normalizedYPosition * normalizedYPosition

      if (distanceSquared > 1) {
        continue
      }

      const glyphSeed = (rowRandomSeed ^ ((colIndex >>> 0) * 73856093)) >>> 0
      const characterGlyph = MATRIX_SCRAMBLE_GLYPHS[glyphSeed % MATRIX_SCRAMBLE_GLYPHS.length] ?? '0'
      const rimFalloff = clamp((1 - Math.sqrt(distanceSquared)) / 0.4, 0, 1)
      const glyphFlicker = 0.7 + 0.3 * (((glyphSeed >>> 5) % 100) / 100)
      const wavePhaseShift = (glyphSeed & 7) * 0.35
      const waveInterference =
        Math.sin(normalizedXPosition * 4.5 + elapsedSeconds * 1.3 + wavePhaseShift) *
        Math.sin(normalizedYPosition * 4.5 - elapsedSeconds * 0.9 + wavePhaseShift)
      const brightnessBoost = 1 + clamp((waveInterference - 0.25) / 0.75, 0, 1) * 2.6
      const glyphAlpha = clamp(
        (darkTheme ? 0.22 : 0.3) * rimFalloff * glyphFlicker * latitudeAttenuation * brightnessBoost,
        0,
        0.9
      )

      if (glyphAlpha < 0.02) {
        continue
      }

      ctx.fillStyle = rgba(primary, glyphAlpha)
      ctx.fillText(characterGlyph, centerOriginX + cellScreenX, centerOriginY + rowIndex * dynamicCellDimension)
    }
  }

  ctx.restore()
  ctx.globalAlpha = 1
}
