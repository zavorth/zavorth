import type { SwarmPoint } from './SwarmMotionTypes';

/** Quartic ease-out for silky cursor deceleration. */
export function easeOutQuart(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 4);
}

/** Cubic ease-out for box dragging and cable drawing. */
export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/** Computes an organic perpendicular arc control point between two coordinates. */
export function computeOrganicControlPoint(start: SwarmPoint, end: SwarmPoint): SwarmPoint {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  }
  const arcAmount = Math.min(48, dist * 0.16) * (dx >= 0 ? -1 : 1);
  return {
    x: (start.x + end.x) / 2 + (dy / dist) * arcAmount,
    y: (start.y + end.y) / 2 - (dx / dist) * arcAmount,
  };
}

/** Evaluates a quadratic Bezier curve at progress `t` in [0, 1]. */
export function evaluateQuadraticBezier(
  start: SwarmPoint,
  control: SwarmPoint,
  end: SwarmPoint,
  t: number,
): SwarmPoint {
  const inv = 1 - t;
  return {
    x: inv * inv * start.x + 2 * inv * t * control.x + t * t * end.x,
    y: inv * inv * start.y + 2 * inv * t * control.y + t * t * end.y,
  };
}

/** Computes a subtle kinetic tilt angle (degrees) from horizontal velocity. */
export function computeKineticTilt(deltaX: number): number {
  return Math.max(-8, Math.min(8, deltaX * 0.45));
}
