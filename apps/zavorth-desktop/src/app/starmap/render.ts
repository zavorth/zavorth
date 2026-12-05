import { clamp, nodeRadius } from './geometry';
import { ellipsize } from './text';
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
  const { adjacency, byId, ctx, dpr, fades, focusId, hoverLink, links, nodes, palette, size, vp } = scene;
  const { h, w } = size;
  const { darkTheme } = palette;
  let animating = false;
  const ringLabelRects: RingLabelRect[] = [];

  const fadeAlpha = (bucket: Map<string, number>, key: string, target: number, snapUp = false) => {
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

  ctx.fillStyle = darkTheme ? '#18181b' : '#fafafa';
  ctx.fillRect(0, 0, w, h);

  const focused = focusId ? (byId.get(focusId) ?? null) : null;
  const focusNeighbors = focused ? (adjacency.get(focused.id) ?? new Set<string>()) : new Set<string>();
  const linkKey = (a: string, b: string) => (a < b ? `${a}\0${b}` : `${b}\0${a}`);

  for (const link of links) {
    const a = typeof link.source === 'string' ? byId.get(link.source) : link.source;
    const b = typeof link.target === 'string' ? byId.get(link.target) : link.target;
    if (!a || !b) continue;

    const isFocusedLink = Boolean(focused && (a.id === focused.id || b.id === focused.id));
    const isHoveredLink = hoverLink === linkKey(a.id, b.id);

    const targetAlpha = isFocusedLink || isHoveredLink ? 0.9 : focused ? 0.06 : 0.35;
    const alpha = fadeAlpha(fades.links, linkKey(a.id, b.id), targetAlpha);
    if (alpha < 0.02) continue;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(projX(a.x), projY(a.y));
    ctx.lineTo(projX(b.x), projY(b.y));

    if (isFocusedLink || isHoveredLink) {
      ctx.strokeStyle = darkTheme ? `rgba(228, 228, 231, ${alpha})` : `rgba(24, 24, 27, ${alpha})`;
      ctx.lineWidth = 1.4;
    } else {
      ctx.strokeStyle = darkTheme ? `rgba(161, 161, 170, ${alpha})` : `rgba(113, 113, 122, ${alpha})`;
      ctx.lineWidth = 1.0;
    }
    ctx.stroke();
    ctx.restore();
  }

  interface ProjectedNode {
    n: SimNode;
    sx: number;
    sy: number;
    r: number;
    isFocus: boolean;
    isNeighbor: boolean;
    isMemory: boolean;
    alpha: number;
  }

  const projectedNodes: ProjectedNode[] = [];

  for (const n of nodes) {
    const isFocus = focused?.id === n.id;
    const isNeighbor = focused ? focusNeighbors.has(n.id) : false;
    const isMemory = n.kind === 'memory';
    const targetAlpha = focused && !isFocus && !isNeighbor ? 0.14 : 1.0;
    const alpha = fadeAlpha(fades.nodes, n.id, targetAlpha);
    const sx = projX(n.x);
    const sy = projY(n.y);
    const baseR = nodeRadius(n);
    const scaleZoom = clamp(vp.k, 0.65, 1.45);
    const r = (isFocus ? baseR * 1.25 : baseR) * scaleZoom;
    projectedNodes.push({ n, sx, sy, r, isFocus, isNeighbor, isMemory, alpha });
  }

  for (const item of projectedNodes) {
    const { sx, sy, r, isFocus, isNeighbor, isMemory, alpha } = item;
    if (sx + r < -20 || sx - r > w + 20 || sy + r < -20 || sy - r > h + 20) continue;

    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);

    if (isFocus) {
      ctx.fillStyle = darkTheme ? `rgba(255, 255, 255, ${alpha})` : `rgba(9, 9, 11, ${alpha})`;
    } else if (isNeighbor) {
      ctx.fillStyle = darkTheme ? `rgba(228, 228, 231, ${alpha})` : `rgba(39, 39, 42, ${alpha})`;
    } else if (isMemory) {
      ctx.fillStyle = darkTheme ? `rgba(212, 212, 216, ${alpha * 0.9})` : `rgba(63, 63, 70, ${alpha * 0.9})`;
    } else {
      ctx.fillStyle = darkTheme ? `rgba(161, 161, 170, ${alpha * 0.85})` : `rgba(82, 82, 91, ${alpha * 0.85})`;
    }

    ctx.fill();

    if (isFocus || isNeighbor) {
      ctx.lineWidth = isFocus ? 2 : 1.2;
      ctx.strokeStyle = darkTheme ? 'rgba(255, 255, 255, 0.5)' : 'rgba(9, 9, 11, 0.4)';
      ctx.stroke();
    }
    ctx.restore();
  }

  const labelThreshold = clamp((vp.k - 0.55) / 0.45, 0, 1);

  interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  const placedBoxes: Box[] = [];
  const topBoundary = 56;
  const bottomBoundary = h - 48;
  const leftBoundary = 14;
  const rightBoundary = w - 14;

  const rectsOverlap = (ax1: number, ay1: number, ax2: number, ay2: number, bx1: number, by1: number, bx2: number, by2: number, pad = 4) =>
    !(ax2 + pad < bx1 || ax1 - pad > bx2 || ay2 + pad < by1 || ay1 - pad > by2);

  const rectIntersectsCircle = (rx1: number, ry1: number, rx2: number, ry2: number, cx: number, cy: number, cr: number) => {
    const closestX = clamp(cx, rx1, rx2);
    const closestY = clamp(cy, ry1, ry2);
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  };

  const labelSorted = [...projectedNodes].sort((a, b) => {
    const scoreA = (a.isFocus ? 1000 : a.isNeighbor ? 500 : 0) + a.n.useCount;
    const scoreB = (b.isFocus ? 1000 : b.isNeighbor ? 500 : 0) + b.n.useCount;
    return scoreB - scoreA;
  });

  ctx.font = '500 11px Inter, ui-sans-serif, system-ui, -apple-system, sans-serif';

  for (const item of labelSorted) {
    const { n, sx, sy, r, isFocus, isNeighbor, alpha } = item;
    if (!isFocus && !isNeighbor && labelThreshold < 0.05) continue;
    if (sx < leftBoundary || sx > rightBoundary || sy < topBoundary || sy > bottomBoundary) continue;

    const labelText = ellipsize(ctx, n.label, 145);
    const tw = ctx.measureText(labelText).width;
    const th = 14;

    type Direction = 'right' | 'left' | 'bottom' | 'top';
    interface Cand {
      drawX: number;
      drawY: number;
      align: CanvasTextAlign;
      baseline: CanvasTextBaseline;
      x1: number;
      x2: number;
      y1: number;
      y2: number;
    }

    const cands: Record<Direction, Cand> = {
      right: { drawX: sx + r + 7, drawY: sy, align: 'left', baseline: 'middle', x1: sx + r + 5, x2: sx + r + 9 + tw, y1: sy - th / 2, y2: sy + th / 2 },
      left: { drawX: sx - r - 7, drawY: sy, align: 'right', baseline: 'middle', x1: sx - r - 9 - tw, x2: sx - r - 5, y1: sy - th / 2, y2: sy + th / 2 },
      bottom: { drawX: sx, drawY: sy + r + 6, align: 'center', baseline: 'top', x1: sx - tw / 2 - 2, x2: sx + tw / 2 + 2, y1: sy + r + 4, y2: sy + r + 6 + th },
      top: { drawX: sx, drawY: sy - r - 6, align: 'center', baseline: 'bottom', x1: sx - tw / 2 - 2, x2: sx + tw / 2 + 2, y1: sy - r - 6 - th, y2: sy - r - 4 },
    };

    const dirOrder: Direction[] =
      sx > rightBoundary - 140
        ? ['left', 'bottom', 'top', 'right']
        : sx < leftBoundary + 140
          ? ['right', 'bottom', 'top', 'left']
          : ['right', 'left', 'bottom', 'top'];

    let chosen: Cand | null = null;

    for (const dir of dirOrder) {
      const cand = cands[dir];
      if (cand.x1 < leftBoundary || cand.x2 > rightBoundary || cand.y1 < topBoundary || cand.y2 > bottomBoundary) {
        continue;
      }
      let collidesWithNode = false;
      for (const other of projectedNodes) {
        if (other.n.id === n.id) continue;
        if (rectIntersectsCircle(cand.x1, cand.y1, cand.x2, cand.y2, other.sx, other.sy, other.r + 6)) {
          collidesWithNode = true;
          break;
        }
      }
      if (collidesWithNode) continue;

      let collidesWithLabel = false;
      for (const placed of placedBoxes) {
        if (rectsOverlap(cand.x1, cand.y1, cand.x2, cand.y2, placed.x1, placed.y1, placed.x2, placed.y2, 4)) {
          collidesWithLabel = true;
          break;
        }
      }
      if (collidesWithLabel) continue;

      chosen = cand;
      break;
    }

    if (!chosen && (isFocus || isNeighbor)) {
      chosen = cands[dirOrder[0]];
    }

    if (chosen) {
      placedBoxes.push({ x1: chosen.x1, x2: chosen.x2, y1: chosen.y1, y2: chosen.y2 });
      ctx.save();
      ctx.textAlign = chosen.align;
      ctx.textBaseline = chosen.baseline;
      ctx.strokeStyle = darkTheme ? '#18181b' : '#fafafa';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(labelText, chosen.drawX, chosen.drawY);

      ctx.fillStyle = isFocus
        ? darkTheme ? '#ffffff' : '#09090b'
        : isNeighbor
          ? darkTheme ? '#f4f4f5' : '#18181b'
          : darkTheme
            ? `rgba(212, 212, 216, ${alpha * 0.85})`
            : `rgba(39, 39, 42, ${alpha * 0.85})`;

      ctx.fillText(labelText, chosen.drawX, chosen.drawY);
      ctx.restore();
    }
  }

  return { animating, ringLabelRects };
}
