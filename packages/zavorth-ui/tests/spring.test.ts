import { describe, expect, it } from 'vitest';
import {
  clampScalar,
  createCubicBezierSolver,
  lerpScalar,
  MotionCurves,
  normalizedSegment,
  SmoothCollapseCurve,
  SpringSimulation,
  TrackedScalar,
} from '../src/motion';

describe('MotionCurves', () => {
  it('evaluates easeOutCubic correctly across interval', () => {
    expect(MotionCurves.easeOutCubic(0)).toBe(0);
    expect(MotionCurves.easeOutCubic(1)).toBe(1);
    expect(MotionCurves.easeOutCubic(0.5)).toBeCloseTo(0.875, 4);
  });

  it('evaluates easeInOutCubic with smooth midpoint symmetry', () => {
    expect(MotionCurves.easeInOutCubic(0)).toBe(0);
    expect(MotionCurves.easeInOutCubic(0.5)).toBeCloseTo(0.5, 4);
    expect(MotionCurves.easeInOutCubic(1)).toBe(1);
    expect(MotionCurves.easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(MotionCurves.easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });

  it('evaluates backOut with tactile overshoot', () => {
    expect(MotionCurves.backOut(0)).toBeCloseTo(0, 4);
    expect(MotionCurves.backOut(1)).toBeCloseTo(1, 4);
    // Peak overshoot occurs near t ~ 0.7 - 0.85 and exceeds 1.0
    const peak = MotionCurves.backOut(0.8);
    expect(peak).toBeGreaterThan(1.0);
  });

  it('evaluates linear and easeInCubic', () => {
    expect(MotionCurves.linear(0.3)).toBe(0.3);
    expect(MotionCurves.easeInCubic(0)).toBe(0);
    expect(MotionCurves.easeInCubic(0.5)).toBeCloseTo(0.125, 4);
    expect(MotionCurves.easeInCubic(1)).toBe(1);
  });

  it('evaluates quinticSmootherstep with zero endpoint derivatives', () => {
    expect(MotionCurves.quinticSmootherstep(0)).toBe(0);
    expect(MotionCurves.quinticSmootherstep(0.5)).toBe(0.5);
    expect(MotionCurves.quinticSmootherstep(1)).toBe(1);
    // Clamped outside [0, 1]
    expect(MotionCurves.quinticSmootherstep(-0.5)).toBe(0);
    expect(MotionCurves.quinticSmootherstep(1.5)).toBe(1);
  });

  it('evaluates dampedDecay asymptotic settling', () => {
    expect(MotionCurves.dampedDecay(0)).toBe(0);
    expect(MotionCurves.dampedDecay(0.5)).toBeGreaterThan(0.6);
    expect(MotionCurves.dampedDecay(1)).toBeGreaterThan(0.95);
  });
});

describe('Scalar Math Utilities', () => {
  it('interpolates linearly with lerpScalar', () => {
    expect(lerpScalar(10, 20, 0)).toBe(10);
    expect(lerpScalar(10, 20, 0.5)).toBe(15);
    expect(lerpScalar(10, 20, 1)).toBe(20);
  });

  it('clamps values strictly with clampScalar', () => {
    expect(clampScalar(5, 0, 10)).toBe(5);
    expect(clampScalar(-2, 0, 10)).toBe(0);
    expect(clampScalar(15, 0, 10)).toBe(10);
  });

  it('maps segments cleanly with normalizedSegment', () => {
    expect(normalizedSegment(15, 10, 20)).toBe(0.5);
    expect(normalizedSegment(5, 10, 20)).toBe(0);
    expect(normalizedSegment(25, 10, 20)).toBe(1);
    expect(normalizedSegment(10, 20, 10)).toBe(0); // Degenerate bounds
  });

  it('solves cubic bezier curves with createCubicBezierSolver', () => {
    const linearSolver = createCubicBezierSolver(0, 0, 1, 1);
    expect(linearSolver(0)).toBe(0);
    expect(linearSolver(0.5)).toBeCloseTo(0.5, 2);
    expect(linearSolver(1)).toBe(1);

    expect(SmoothCollapseCurve(0)).toBe(0);
    expect(SmoothCollapseCurve(1)).toBe(1);
    expect(SmoothCollapseCurve(0.5)).toBeGreaterThan(0);
    expect(SmoothCollapseCurve(0.5)).toBeLessThan(1);
  });
});

describe('SpringSimulation (RK4)', () => {
  it('initialises with matching value and target, zero velocity', () => {
    const spring = new SpringSimulation(100);
    expect(spring.value).toBe(100);
    expect(spring.target).toBe(100);
    expect(spring.velocity).toBe(0);
    expect(spring.isSettled()).toBe(true);
  });

  it('converges deterministically towards target over successive RK4 steps', () => {
    const spring = new SpringSimulation(0, 0.5, 0.72);
    spring.target = 200;

    const dt = 1 / 60;
    // Step forward 90 frames (1.5 seconds)
    for (let frame = 0; frame < 90; frame++) {
      spring.step(dt);
    }

    // With 0.5s response, spring must settle comfortably within 1.5 seconds
    expect(spring.value).toBeCloseTo(200, 2);
    expect(spring.isSettled()).toBe(true);
  });

  it('guarantees identical numeric output given identical step inputs (determinism)', () => {
    const springA = new SpringSimulation(50, 0.4, 0.8);
    const springB = new SpringSimulation(50, 0.4, 0.8);
    springA.target = 150;
    springB.target = 150;

    const dt = 0.016;
    for (let i = 0; i < 30; i++) {
      const valA = springA.step(dt);
      const valB = springB.step(dt);
      expect(valA).toBe(valB);
      expect(springA.velocity).toBe(springB.velocity);
    }
  });

  it('snaps immediately to destination zeroing momentum', () => {
    const spring = new SpringSimulation(0);
    spring.target = 100;
    spring.step(0.1);
    expect(spring.velocity).not.toBe(0);

    spring.snapTo(350);
    expect(spring.value).toBe(350);
    expect(spring.target).toBe(350);
    expect(spring.velocity).toBe(0);
    expect(spring.isSettled()).toBe(true);
  });

  it('handles negative or zero deltaSeconds as a no-op', () => {
    const spring = new SpringSimulation(10);
    spring.target = 50;
    expect(spring.step(0)).toBe(10);
    expect(spring.step(-0.016)).toBe(10);
    expect(spring.value).toBe(10);
  });

  it('supports runtime reconfiguration of response and damping ratio', () => {
    const spring = new SpringSimulation(0, 0.5, 0.72);
    spring.configure(0.2, 0.95);
    spring.target = 50;
    spring.step(0.016);
    expect(spring.value).toBeGreaterThan(0);
  });
});

describe('TrackedScalar', () => {
  it('manages lifecycle between idle, spring, and settling', () => {
    const scalar = new TrackedScalar(0);
    expect(scalar.mode).toBe('idle');
    expect(scalar.isAnimating).toBe(false);
    expect(scalar.isSettled).toBe(true);

    scalar.animateSpring(100, 0.4, 0.75);
    expect(scalar.mode).toBe('spring');
    expect(scalar.isAnimating).toBe(true);

    const dt = 1 / 60;
    for (let frame = 0; frame < 120; frame++) {
      scalar.step(dt);
      if (!scalar.isAnimating) break;
    }

    expect(scalar.mode).toBe('idle');
    expect(scalar.value).toBe(100);
    expect(scalar.isSettled).toBe(true);
  });

  it('executes bezier transitions and automatically settles upon completion', () => {
    const scalar = new TrackedScalar(0);
    scalar.animateBezier(200, 200, 1000);
    expect(scalar.mode).toBe('bezier');
    expect(scalar.isAnimating).toBe(true);

    // Step at halfway point (t = 1100ms)
    scalar.step(0.1, 1100);
    expect(scalar.value).toBeGreaterThan(0);
    expect(scalar.value).toBeLessThan(200);
    expect(scalar.mode).toBe('bezier');

    // Step at completion (t = 1250ms >= 1000 + 200)
    scalar.step(0.1, 1250);
    expect(scalar.value).toBe(200);
    expect(scalar.mode).toBe('idle');
    expect(scalar.isSettled).toBe(true);
  });

  it('interrupts animation on snapTo', () => {
    const scalar = new TrackedScalar(0);
    scalar.animateSpring(100);
    scalar.step(0.05);
    expect(scalar.isAnimating).toBe(true);

    scalar.snapTo(500);
    expect(scalar.value).toBe(500);
    expect(scalar.mode).toBe('idle');
    expect(scalar.isAnimating).toBe(false);
  });
});
