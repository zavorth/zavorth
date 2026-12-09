/**
 * Runge-Kutta 4th Order (RK4) physics simulation and tracked scalar state machine.
 *
 * Implements deterministic numerical integration of a damped harmonic oscillator.
 * Eliminates frame-rate dependency, prevents overshoot blowups, and guarantees
 * predictable settling behavior across all surface transitions.
 */

import { clampScalar, lerpScalar, SmoothCollapseCurve } from './curves';

export interface SpringParameters {
  readonly responseSeconds: number;
  readonly dampingRatio: number;
}

/** Smooth spring parameters for drawer and modal sheet presentations. */
export const SHEET_SPRING: SpringParameters = {
  responseSeconds: 0.36,
  dampingRatio: 0.78,
};

/**
 * Deterministic harmonic oscillator simulation using Runge-Kutta 4th Order (RK4) integration.
 * Evaluates the differential equation: x'' = omega^2 * (x_target - x) - 2 * zeta * omega * x'.
 */
export class SpringSimulation {
  public value: number;
  public target: number;
  public velocity = 0;

  private naturalFrequency: number;
  private dampingRatio: number;
  private responseSeconds: number;

  constructor(initialValue: number, responseSeconds = 0.5, dampingRatio = 0.72) {
    this.value = initialValue;
    this.target = initialValue;
    this.responseSeconds = responseSeconds;
    this.dampingRatio = dampingRatio;
    this.naturalFrequency = (2 * Math.PI) / responseSeconds;
  }

  /**
   * Reconfigures oscillation parameters without resetting position or velocity.
   */
  public configure(responseSeconds: number, dampingRatio: number): void {
    this.responseSeconds = responseSeconds;
    this.dampingRatio = dampingRatio;
    this.naturalFrequency = (2 * Math.PI) / responseSeconds;
  }

  /**
   * Immediately sets value and target to destination, zeroing out momentum.
   */
  public snapTo(newValue: number): void {
    this.value = newValue;
    this.target = newValue;
    this.velocity = 0;
  }

  /**
   * Returns true when displacement from target and instantaneous velocity
   * fall within specified tolerance thresholds (defaults: 0.01 and 0.05).
   */
  public isSettled(positionTolerance = 0.01, velocityTolerance = 0.05): boolean {
    return (
      Math.abs(this.target - this.value) < positionTolerance &&
      Math.abs(this.velocity) < velocityTolerance
    );
  }

  /**
   * Advances the simulation forward by deltaSeconds using RK4 integration.
   * Returns the updated position value.
   */
  public step(deltaSeconds: number): number {
    if (deltaSeconds <= 0) return this.value;

    const omega = this.naturalFrequency;
    const omegaSquare = omega * omega;
    const dampingCoeff = 2 * this.dampingRatio * omega;

    const computeDerivatives = (
      currentPos: number,
      currentVel: number,
    ): { readonly deltaPos: number; readonly deltaVel: number } => {
      const acceleration = omegaSquare * (this.target - currentPos) - dampingCoeff * currentVel;
      return { deltaPos: currentVel, deltaVel: acceleration };
    };

    const dt = deltaSeconds;
    const k1 = computeDerivatives(this.value, this.velocity);
    const k2 = computeDerivatives(
      this.value + 0.5 * dt * k1.deltaPos,
      this.velocity + 0.5 * dt * k1.deltaVel,
    );
    const k3 = computeDerivatives(
      this.value + 0.5 * dt * k2.deltaPos,
      this.velocity + 0.5 * dt * k2.deltaVel,
    );
    const k4 = computeDerivatives(
      this.value + dt * k3.deltaPos,
      this.velocity + dt * k3.deltaVel,
    );

    this.value += (dt / 6) * (k1.deltaPos + 2 * k2.deltaPos + 2 * k3.deltaPos + k4.deltaPos);
    this.velocity += (dt / 6) * (k1.deltaVel + 2 * k2.deltaVel + 2 * k3.deltaVel + k4.deltaVel);

    return this.value;
  }
}

export type TrackedScalarMode = 'spring' | 'bezier' | 'idle';

/**
 * Higher-level scalar transition manager supporting both RK4 physical spring dynamics
 * and analytical bezier curve interpolations with smooth settle states.
 */
export class TrackedScalar {
  private readonly simulation: SpringSimulation;
  private startPosition = 0;
  private targetPosition = 0;
  private startTimestamp = 0;
  private durationMs = 0;
  private currentMode: TrackedScalarMode = 'idle';

  constructor(initialValue: number) {
    this.simulation = new SpringSimulation(initialValue);
    this.startPosition = initialValue;
    this.targetPosition = initialValue;
  }

  public get value(): number {
    return this.simulation.value;
  }

  public get target(): number {
    return this.simulation.target;
  }

  public get velocity(): number {
    return this.simulation.velocity;
  }

  public get mode(): TrackedScalarMode {
    return this.currentMode;
  }

  public get isAnimating(): boolean {
    return this.currentMode !== 'idle';
  }

  public get isSettled(): boolean {
    return !this.isAnimating && this.simulation.isSettled();
  }

  /**
   * Instantly snaps the tracked scalar to the target position, terminating any active animation.
   */
  public snapTo(target: number): void {
    this.simulation.snapTo(target);
    this.startPosition = target;
    this.targetPosition = target;
    this.currentMode = 'idle';
  }

  /**
   * Initiates continuous RK4 spring animation towards the target position.
   */
  public animateSpring(target: number, responseSeconds = 0.5, dampingRatio = 0.72): void {
    this.simulation.configure(responseSeconds, dampingRatio);
    this.simulation.target = target;
    this.targetPosition = target;
    this.currentMode = 'spring';
  }

  /**
   * Initiates analytical cubic bezier animation towards the target position across durationMs.
   */
  public animateBezier(target: number, durationMs = 340, timestamp = 0): void {
    this.startPosition = this.simulation.value;
    this.targetPosition = target;
    this.startTimestamp = timestamp;
    this.durationMs = durationMs > 0 ? durationMs : 1;
    this.simulation.target = target;
    this.simulation.velocity = 0;
    this.currentMode = 'bezier';
  }

  /**
   * Advances the motion state by deltaSeconds (and wall timestamp for bezier curves).
   * Automatically switches mode to 'idle' once target is settled.
   */
  public step(deltaSeconds: number, timestamp = 0): number {
    if (this.currentMode === 'spring') {
      this.simulation.step(deltaSeconds);
      if (this.simulation.isSettled()) {
        this.simulation.value = this.simulation.target;
        this.simulation.velocity = 0;
        this.currentMode = 'idle';
      }
    } else if (this.currentMode === 'bezier') {
      const elapsed = timestamp - this.startTimestamp;
      const progress = clampScalar(elapsed / this.durationMs, 0, 1);
      const interpolated = SmoothCollapseCurve(progress);
      this.simulation.value = lerpScalar(this.startPosition, this.targetPosition, interpolated);
      if (progress >= 1) {
        this.simulation.value = this.targetPosition;
        this.simulation.velocity = 0;
        this.currentMode = 'idle';
      }
    }
    return this.simulation.value;
  }
}
