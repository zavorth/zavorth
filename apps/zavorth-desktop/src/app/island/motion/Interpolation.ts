export type EasingFunction = (progress: number) => number;

export const MotionCurves = {
  easeOutCubic: (t: number): number => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  backOut: (t: number): number => {
    const overshoot = 1.7;
    return 1 + (overshoot + 1) * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
  },
  linear: (t: number): number => t,
  easeInCubic: (t: number): number => t * t * t,
  quinticSmootherstep: (t: number): number => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * c * (c * (c * 6 - 15) + 10);
  },
  dampedDecay: (t: number, lambda = 4.8): number => {
    const c = Math.max(0, Math.min(1, t));
    return 1 - Math.exp(-lambda * c) * (1 + lambda * c);
  },
};

export function lerpScalar(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

export function clampScalar(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizedSegment(value: number, segmentStart: number, segmentEnd: number): number {
  if (segmentEnd <= segmentStart) return 0;
  return clampScalar((value - segmentStart) / (segmentEnd - segmentStart), 0, 1);
}

export function createCubicBezierSolver(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
): EasingFunction {
  const calculateX = (t: number): number =>
    (1 - t) ** 2 * 3 * t * p1x + 3 * (1 - t) * t * t * p2x + t ** 3;
  const calculateY = (t: number): number =>
    (1 - t) ** 2 * 3 * t * p1y + 3 * (1 - t) * t * t * p2y + t ** 3;

  return (targetX: number): number => {
    if (targetX <= 0) return 0;
    if (targetX >= 1) return 1;

    let lower = 0;
    let upper = 1;
    let t = targetX;
    for (let iteration = 0; iteration < 12; iteration++) {
      const currentX = calculateX(t);
      if (currentX < targetX) {
        lower = t;
      } else {
        upper = t;
      }
      t = (lower + upper) / 2;
    }
    return calculateY(t);
  };
}

export const SmoothCollapseCurve: EasingFunction = createCubicBezierSolver(0.45, 0, 0.2, 1);
