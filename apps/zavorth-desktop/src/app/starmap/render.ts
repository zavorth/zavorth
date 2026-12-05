import { getCategoryStyle, rgba } from './color';
import { clamp, nodeRadius } from './geometry';
import type {
  FadeBuckets,
  MemoryCard,
  Palette,
  Ring,
  RingLabelRect,
  SimLink,
  SimNode,
  Viewport,
} from './types';

export interface Scene {
  adjacency: Map<string, Set<string>>;
  byId: Map<string, SimNode>;
  ctx: CanvasRenderingContext2D;
  dpr: number;
  fades: FadeBuckets;
  focusId: null | string;
  hoverId: null | string;
  hoverLink: null | string;
  hoverRing: null | number;
  links: SimLink[];
  memById: Map<string, MemoryCard>;
  nodes: SimNode[];
  palette: Palette;
  reveal: number;
  rings: Ring[];
  selectedRing: null | number;
  size: { h: number; w: number };
  snapMotion?: boolean;
  vp: Viewport;
}

export interface DrawResult {
  animating: boolean;
  ringLabelRects: RingLabelRect[];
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
    nodes,
    palette,
    size,
    vp,
  } = scene;

  const { h, w } = size;
  const { darkTheme } = palette;
  let animating = false;
  const ringLabelRects: RingLabelRect[] = [];
  const canvasBg = darkTheme ? '#18181b' : '#fafafa';

  const fadeAlpha = (
    bucket: Map<string, number>,
    key: string,
    target: number,
    snapUp = false,
  ): number => {
    const targetAlpha = clamp(target, 0, 1);
    const prev = bucket.get(key);

    if (scene.snapMotion || prev == null || (snapUp && targetAlpha > prev)) {
      bucket.set(key, targetAlpha);
      return targetAlpha;
    }

    const rate = targetAlpha > prev ? 0.28 : 0.22;
    const next = prev + (targetAlpha - prev) * rate;

    if (Math.abs(next - targetAlpha) < 0.01) {
      bucket.set(key, targetAlpha);
      return targetAlpha;
    }

    animating = true;
    bucket.set(key, next);
    return next;
  };

  const projX = (wx: number) => wx * vp.k + vp.x;
  const projY = (wy: number) => wy * vp.k + vp.y;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = canvasBg;
  ctx.fillRect(0, 0, w, h);

  const focusNode = focusId ? (byId.get(focusId) ?? null) : null;
  const focusSet = focusId ? (adjacency.get(focusId) ?? new Set<string>()) : null;
  const focusCatColor = focusNode ? getCategoryStyle(focusNode.category, focusNode.kind).color : null;

  for (const link of links) {
    const s = typeof link.source === 'object' ? link.source : byId.get(String(link.source));
    const t = typeof link.target === 'object' ? link.target : byId.get(String(link.target));
    if (!s || !t) continue;

    const key = `${s.id}->${t.id}`;
    const isDirectFocusLink = !!focusId && (s.id === focusId || t.id === focusId);
    const isClusterLink =
      !!focusId && !isDirectFocusLink && !!focusSet && focusSet.has(s.id) && focusSet.has(t.id);

    const isHovered = key === hoverLink;
    const targetAlpha = isDirectFocusLink
      ? darkTheme
        ? 0.55
        : 0.42
      : isClusterLink
        ? 0.14
        : isHovered
          ? 0.55
          : focusId
            ? 0.03
            : darkTheme
              ? 0.18
              : 0.14;

    const linkAlpha = fadeAlpha(fades.links, key, targetAlpha, isDirectFocusLink);
    if (linkAlpha < 0.005) continue;

    const x1 = projX(s.x);
    const y1 = projY(s.y);
    const x2 = projX(t.x);
    const y2 = projY(t.y);

    if (isDirectFocusLink) {
      ctx.strokeStyle = darkTheme
        ? `rgba(228, 228, 231, ${linkAlpha})`
        : `rgba(82, 82, 91, ${linkAlpha})`;
      ctx.lineWidth = 1.0;
    } else {
      ctx.strokeStyle = darkTheme
        ? `rgba(161, 161, 170, ${linkAlpha})`
        : `rgba(113, 113, 122, ${linkAlpha})`;
      ctx.lineWidth = isHovered ? 1.05 : 0.7;
    }

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  interface ProjectedNode {
    alpha: number;
    isFocus: boolean;
    isHighlighted: boolean;
    isNeighbor: boolean;
    n: SimNode;
    r: number;
    sx: number;
    sy: number;
  }

  const projectedNodes: ProjectedNode[] = [];
  for (const n of nodes) {
    const isFocus = n.id === focusId;
    const isNeighbor = !!focusSet && focusSet.has(n.id);
    const isHighlighted = isFocus || isNeighbor;

    const targetAlpha = focusId ? (isHighlighted ? 1 : 0.14) : 1;
    const alpha = fadeAlpha(fades.nodes, n.id, targetAlpha, isHighlighted);
    if (alpha < 0.005) continue;

    const sx = projX(n.x);
    const sy = projY(n.y);
    const baseR = nodeRadius(n) * clamp(vp.k * 0.95, 0.75, 1.4);
    const r = isFocus ? baseR * 1.25 : isNeighbor ? baseR * 1.06 : baseR;
    projectedNodes.push({ alpha, isFocus, isHighlighted, isNeighbor, n, r, sx, sy });
  }

  for (const item of projectedNodes) {
    const { alpha, isFocus, isNeighbor, n, r, sx, sy } = item;
    if (sx + r < -20 || sx - r > w + 20 || sy + r < -20 || sy - r > h + 20) continue;

    const catStyle = getCategoryStyle(n.category, n.kind);
    const monoAccent = darkTheme ? { r: 244, g: 244, b: 245 } : { r: 63, g: 63, b: 70 };
    const dotColor = isFocus
      ? monoAccent
      : isNeighbor
        ? (darkTheme ? { r: 212, g: 212, b: 216 } : { r: 113, g: 113, b: 122 })
        : darkTheme
          ? catStyle.color
          : { r: 148, g: 163, b: 184 };

    if (isFocus) {
      // Soft ambient aura
      ctx.fillStyle = rgba(monoAccent, darkTheme ? 0.14 : 0.1);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 6, 0, Math.PI * 2);
      ctx.fill();

      // Gentle breathing ripple
      const pulseT = (performance.now() % 2000) / 2000;
      const pulseR = r + 3 + pulseT * 12;
      const pulseAlpha = (1 - pulseT) * (darkTheme ? 0.28 : 0.22);
      ctx.strokeStyle = rgba(monoAccent, pulseAlpha);
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      animating = true;
    }

    // Clean canvas separator halo so links terminate cleanly at the node edge
    if (isFocus || isNeighbor) {
      ctx.fillStyle = canvasBg;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = rgba(dotColor, alpha);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    if (isFocus) {
      ctx.strokeStyle = rgba(monoAccent, darkTheme ? 0.8 : 0.65);
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const rectIntersectsCircle = (
    rx1: number,
    ry1: number,
    rx2: number,
    ry2: number,
    cx: number,
    cy: number,
    radius: number,
  ): boolean => {
    const closestX = Math.max(rx1, Math.min(cx, rx2));
    const closestY = Math.max(ry1, Math.min(cy, ry2));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  };

  const rectsOverlap = (
    ax1: number,
    ay1: number,
    ax2: number,
    ay2: number,
    bx1: number,
    by1: number,
    bx2: number,
    by2: number,
    pad = 6,
  ): boolean => !(ax2 + pad < bx1 || ax1 > bx2 + pad || ay2 + pad < by1 || ay1 > by2 + pad);

  interface PlacedBox {
    x1: number;
    x2: number;
    y1: number;
    y2: number;
  }
  const placedBoxes: PlacedBox[] = [];

  const labelCandidates = [...projectedNodes].sort((a, b) => {
    if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
    if (a.isNeighbor !== b.isNeighbor) return a.isNeighbor ? -1 : 1;
    if ((a.n.pinned || false) !== (b.n.pinned || false)) return a.n.pinned ? -1 : 1;
    return (b.n.useCount || 0) - (a.n.useCount || 0);
  });

  const rightBoundary = focusId ? w - 388 : w - 16;
  const leftBoundary = 16;
  const topBoundary = 48;
  const bottomBoundary = h - 24;

  type Direction = 'bottom' | 'left' | 'right' | 'top';
  interface Cand {
    align: CanvasTextAlign;
    baseline: CanvasTextBaseline;
    dir: Direction;
    drawX: number;
    drawY: number;
    x1: number;
    x2: number;
    y1: number;
    y2: number;
  }

  for (const item of labelCandidates) {
    const { alpha, isFocus, isNeighbor, n, r, sx, sy } = item;
    const isMajor = Boolean(n.pinned || n.useCount >= 30 || item.isHighlighted);
    const showLabel = focusId ? (isFocus || isNeighbor) : (vp.k > 0.65 || isMajor);
    if (!showLabel) continue;

    const labelText = n.label;
    ctx.font = isFocus
      ? '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
      : isNeighbor
        ? '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif'
        : '400 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif';

    const metrics = ctx.measureText(labelText);
    const textW = metrics.width;
    const halfH = isFocus ? 9 : 7;
    const gap = isFocus ? 10 : 7;

    const cands: Record<Direction, Cand> = {
      right: {
        align: 'left',
        baseline: 'middle',
        dir: 'right',
        drawX: sx + r + gap,
        drawY: sy,
        x1: sx + r + gap - 3,
        x2: sx + r + gap + textW + 4,
        y1: sy - halfH,
        y2: sy + halfH,
      },
      left: {
        align: 'right',
        baseline: 'middle',
        dir: 'left',
        drawX: sx - r - gap,
        drawY: sy,
        x1: sx - r - gap - textW - 4,
        x2: sx - r - gap + 3,
        y1: sy - halfH,
        y2: sy + halfH,
      },
      bottom: {
        align: 'center',
        baseline: 'top',
        dir: 'bottom',
        drawX: sx,
        drawY: sy + r + gap - 1,
        x1: sx - textW / 2 - 4,
        x2: sx + textW / 2 + 4,
        y1: sy + r + gap - 3,
        y2: sy + r + gap + halfH * 2,
      },
      top: {
        align: 'center',
        baseline: 'bottom',
        dir: 'top',
        drawX: sx,
        drawY: sy - r - gap + 1,
        x1: sx - textW / 2 - 4,
        x2: sx + textW / 2 + 4,
        y1: sy - r - gap - halfH * 2,
        y2: sy - r - gap + 3,
      },
    };

    const dirOrder: Direction[] = sx > (rightBoundary - 140)
      ? ['left', 'bottom', 'top', 'right']
      : sx < (leftBoundary + 140)
        ? ['right', 'bottom', 'top', 'left']
        : ['right', 'bottom', 'top', 'left'];

    let chosen: Cand | null = null;

    for (const dir of dirOrder) {
      const cand = cands[dir];

      if (
        cand.x1 < leftBoundary ||
        cand.x2 > rightBoundary ||
        cand.y1 < topBoundary ||
        cand.y2 > bottomBoundary
      ) {
        continue;
      }

      let collidesWithNode = false;
      for (const other of projectedNodes) {
        if (other.n.id === n.id) continue;
        if (rectIntersectsCircle(cand.x1, cand.y1, cand.x2, cand.y2, other.sx, other.sy, other.r + 8)) {
          collidesWithNode = true;
          break;
        }
      }
      if (collidesWithNode) continue;

      let collidesWithLabel = false;
      for (const placed of placedBoxes) {
        if (rectsOverlap(cand.x1, cand.y1, cand.x2, cand.y2, placed.x1, placed.y1, placed.x2, placed.y2, 6)) {
          collidesWithLabel = true;
          break;
        }
      }
      if (collidesWithLabel) continue;

      chosen = cand;
      break;
    }

    // Only the focused node itself falls back to rendering if all 4 directions collide;
    // colliding neighbor labels are cleanly omitted so text never overlaps.
    if (!chosen && isFocus) {
      chosen = cands[dirOrder[0]];
    }

    if (chosen) {
      placedBoxes.push({ x1: chosen.x1, x2: chosen.x2, y1: chosen.y1, y2: chosen.y2 });

      ctx.save();
      ctx.textAlign = chosen.align;
      ctx.textBaseline = chosen.baseline;

      if (isFocus) {
        const pillX = chosen.x1 - 3;
        const pillY = chosen.y1 - 1;
        const pillW = chosen.x2 - chosen.x1 + 6;
        const pillH = chosen.y2 - chosen.y1 + 2;
        ctx.fillStyle = darkTheme ? 'rgba(24, 24, 27, 0.92)' : 'rgba(255, 255, 255, 0.94)';
        ctx.strokeStyle = darkTheme ? 'rgba(255, 255, 255, 0.14)' : 'rgba(9, 9, 11, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 6);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = canvasBg;
        ctx.lineWidth = 4;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(labelText, chosen.drawX, chosen.drawY);
      }

      ctx.fillStyle = isFocus
        ? (darkTheme ? '#fafafa' : '#09090b')
        : isNeighbor
          ? (darkTheme ? '#e4e4e7' : '#27272a')
          : darkTheme
            ? `rgba(212, 212, 216, ${alpha * 0.85})`
            : `rgba(63, 63, 70, ${alpha * 0.85})`;

      ctx.fillText(labelText, chosen.drawX, chosen.drawY);
      ctx.restore();
    }
  }

  return { animating, ringLabelRects };
}

export function drawScramble(_args: {
  ctx: CanvasRenderingContext2D;
  dpr: number;
  palette: Palette;
  rings: Ring[];
  vp: Viewport;
}): void {
  // Clean matte canvas without center scramble
}
