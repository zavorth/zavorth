/**
 * Motion curves and scalar interpolation primitives for Zavorth surfaces.
 *
 * Provides analytical easing curves, clamped scalar arithmetic, segment normalisation,
 * and a deterministic bisection cubic bezier solver for smooth collapse/expand transitions.
 */

export type EasingFunction = (progress: number) => number;

/**
 * Standard easing functions used across Zavorth motion sequences.
 */
export const MotionCurves = {
  /** Decelerating cubic curve for incoming elements and snappy arrivals. */
  easeOutCubic: (t: number): number => 1 - Math.pow(1 - t, 3),

  /** S-curve cubic acceleration and deceleration for symmetrical transitions. */
  easeInOutCubic: (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,

  /** Overshooting curve with standard 1.7 overshoot constant for tactile springs and pops. */
  backOut: (t: number): number => {
    const overshoot = 1.70158;
    const factor = overshoot + 1;
    const shifted = t - 1;
    return 1 + factor * Math.pow(shifted, 3) + overshoot * Math.pow(shifted, 2);
  },

  /** Constant rate of change across interval. */
  linear: (t: number): number => t,

  /** Accelerating cubic curve for element dismissals and exits. */
  easeInCubic: (t: number): number => t * t * t,

  /** Ken Perlin's quintic polynomial (6t^5 - 15t^4 + 10t^3) with zero 1st & 2nd derivatives at endpoints. */
  quinticSmootherstep: (t: number): number => {
    const clamped = Math.max(0, Math.min(1, t));
    return clamped * clamped * clamped * (clamped * (clamped * 6 - 15) + 10);
  },

  /** Critically damped physical impulse response with decay constant lambda (default 4.8). */
  dampedDecay: (t: number, lambda = 4.8): number => {
    const clamped = Math.max(0, Math.min(1, t));
    return 1 - Math.exp(-lambda * clamped) * (1 + lambda * clamped);
  },
} as const;

/**
 * Linearly interpolates between start and end scalars at fractional position t.
 */
export function lerpScalar(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

/**
 * Constrains a scalar value to remain strictly within [min, max].
 */
export function clampScalar(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Maps a scalar value into a normalised [0, 1] interval relative to a defined segment window.
 * Returns 0 if segmentEnd is not greater than segmentStart.
 */
export function normalizedSegment(value: number, segmentStart: number, segmentEnd: number): number {
  if (segmentEnd <= segmentStart) return 0;
  return clampScalar((value - segmentStart) / (segmentEnd - segmentStart), 0, 1);
}

/**
 * Creates a deterministic cubic-bezier timing curve solver using binary bisection.
 * Evaluates points (p1x, p1y) and (p2x, p2y) with endpoints (0, 0) and (1, 1).
 */
export function createCubicBezierSolver(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
): EasingFunction {
  const sampleX = (t: number): number => {
    const oneMinusT = 1 - t;
    return 3 * oneMinusT * oneMinusT * t * p1x + 3 * oneMinusT * t * t * p2x + t * t * t;
  };

  const sampleY = (t: number): number => {
    const oneMinusT = 1 - t;
    return 3 * oneMinusT * oneMinusT * t * p1y + 3 * oneMinusT * t * t * p2y + t * t * t;
  };

  return (targetX: number): number => {
    if (targetX <= 0) return 0;
    if (targetX >= 1) return 1;

    let lowerBound = 0;
    let upperBound = 1;
    let currentT = targetX;

    for (let iteration = 0; iteration < 12; iteration++) {
      const estimatedX = sampleX(currentT);
      if (estimatedX < targetX) {
        lowerBound = currentT;
      } else {
        upperBound = currentT;
      }
      currentT = (lowerBound + upperBound) / 2;
    }

    return sampleY(currentT);
  };
}

/**
 * Custom cubic-bezier solver specifically tuned for accordion expansion and collapse (0.45, 0, 0.2, 1).
 */
export const SmoothCollapseCurve: EasingFunction = createCubicBezierSolver(0.45, 0, 0.2, 1);
