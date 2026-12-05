import type { StarmapNode } from '@/core/starmap/StarmapContracts';
import { AGE_GRADIENT, FIT_PADDING, RING_INNER, RING_OUTER, TILT, ZOOM_MAX, ZOOM_MIN } from './constants';
import type { Ring, Shape, Viewport } from './types';

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function nodeRadius(n: StarmapNode): number {
  const centralityBoost = typeof n.centrality === 'number' ? Math.max(0, Math.min(1, n.centrality)) * 2.2 : 0;
  if (n.kind === 'memory') {
    return 4.2 + Math.min(3, Math.sqrt(Math.max(0, n.useCount)) * 0.35) + centralityBoost * 0.6;
  }
  const base = n.state === 'archived' || n.state === 'stale' ? 3.2 : 4.2;
  return base + Math.min(5.5, Math.sqrt(Math.max(0, n.useCount)) * 0.45) + (n.pinned ? 1.8 : 0) + centralityBoost;
}

export function recencyInk(rec: number): number {
  const reach = Math.max(0.01, AGE_GRADIENT.reach);
  const mid = clamp(AGE_GRADIENT.mid, 0.01, 0.99);
  const t = clamp(rec / reach, 0, 1);

  if (t <= mid) {
    const p = t / mid;
    return AGE_GRADIENT.oldInk + (AGE_GRADIENT.midInk - AGE_GRADIENT.oldInk) * (p * p * (3 - 2 * p));
  }

  const p = (t - mid) / (1 - mid);
  return AGE_GRADIENT.midInk + (AGE_GRADIENT.newInk - AGE_GRADIENT.midInk) * (p * p * (3 - 2 * p));
}

export function shapePath(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, r: number): void {
  ctx.beginPath();

  if (shape === 'square') {
    ctx.rect(x - r, y - r, r * 2, r * 2);
    return;
  }

  if (shape === 'circle') {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    return;
  }

  const pts = shape === 'diamond' ? 4 : shape === 'triangle' ? 3 : 6;
  const rot = shape === 'hexagon' ? Math.PI / 6 : -Math.PI / 2;

  for (let i = 0; i < pts; i += 1) {
    const a = rot + (i / pts) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }

  ctx.closePath();
}

export function fitViewport(w: number, h: number, outer: number = RING_OUTER): Viewport {
  if (w <= 0 || h <= 0) {
    return { k: 1, x: w / 2, y: h / 2 };
  }

  const kFor = (r: number): number => {
    const spanX = (r + 85) * 2;
    return Math.min((w - FIT_PADDING * 2) / spanX, (h - FIT_PADDING * 2) / (spanX * TILT), 1.05);
  };

  const k = clamp(kFor(outer), ZOOM_MIN, ZOOM_MAX);
  return { k, x: w / 2, y: h / 2 };
}

export function radiusForRecency(rec: number, outer: number = RING_OUTER): number {
  return RING_INNER + rec * (outer - RING_INNER);
}

export const fitScale = (w: number, h: number, rings: Ring[]): number =>
  fitViewport(w, h, rings.at(-1)?.r ?? RING_OUTER).k;

export function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? clamp(((px - ax) * dx + (py - ay) * dy) / len, 0, 1) : 0;
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}
