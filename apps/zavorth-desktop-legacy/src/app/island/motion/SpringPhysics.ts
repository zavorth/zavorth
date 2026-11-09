import { clampScalar, lerpScalar, SmoothCollapseCurve } from './Interpolation';

export interface SpringParameters {
  responseSeconds: number;
  dampingRatio: number;
}

export class SpringSimulation {
  public value: number;
  public target: number;
  public velocity = 0;
  private naturalFrequency: number;
  private dampingRatio: number;

  constructor(initialValue: number, responseSeconds = 0.5, dampingRatio = 0.72) {
    this.value = initialValue;
    this.target = initialValue;
    this.naturalFrequency = (2 * Math.PI) / responseSeconds;
    this.dampingRatio = dampingRatio;
  }

  configure(responseSeconds: number, dampingRatio: number): void {
    this.naturalFrequency = (2 * Math.PI) / responseSeconds;
    this.dampingRatio = dampingRatio;
  }

  snapTo(newValue: number): void {
    this.value = newValue;
    this.target = newValue;
    this.velocity = 0;
  }

  get isSettled(): boolean {
    return Math.abs(this.target - this.value) < 0.01 && Math.abs(this.velocity) < 0.05;
  }

  step(deltaSeconds: number): void {
    if (deltaSeconds <= 0) return;

    // Runge-Kutta 4th Order (RK4) numerical integration for damped harmonic oscillation
    const evaluate = (x: number, v: number): { dx: number; dv: number } => {
      const dx = v;
      const dv =
        this.naturalFrequency * this.naturalFrequency * (this.target - x) -
        2 * this.dampingRatio * this.naturalFrequency * v;
      return { dx, dv };
    };

    const dt = deltaSeconds;
    const k1 = evaluate(this.value, this.velocity);
    const k2 = evaluate(this.value + 0.5 * dt * k1.dx, this.velocity + 0.5 * dt * k1.dv);
    const k3 = evaluate(this.value + 0.5 * dt * k2.dx, this.velocity + 0.5 * dt * k2.dv);
    const k4 = evaluate(this.value + dt * k3.dx, this.velocity + dt * k3.dv);

    this.value += (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
    this.velocity += (dt / 6) * (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv);
  }
}

export type TrackedScalarMode = 'spring' | 'bezier' | 'idle';

export class TrackedScalar {
  private readonly simulation: SpringSimulation;
  private startValue = 0;
  private targetValue = 0;
  private startTime = 0;
  private durationMilliseconds = 0;
  private mode: TrackedScalarMode = 'idle';

  constructor(initialValue: number) {
    this.simulation = new SpringSimulation(initialValue);
  }

  get value(): number {
    return this.simulation.value;
  }

  get isAnimating(): boolean {
    return this.mode !== 'idle';
  }

  snapTo(target: number): void {
    this.simulation.snapTo(target);
    this.mode = 'idle';
  }

  animateSpring(target: number, responseSeconds = 0.5, dampingRatio = 0.72): void {
    this.simulation.configure(responseSeconds, dampingRatio);
    this.simulation.target = target;
    this.mode = 'spring';
  }

  animateBezier(target: number, durationMilliseconds = 340, timestamp = performance.now()): void {
    this.startValue = this.simulation.value;
    this.targetValue = target;
    this.startTime = timestamp;
    this.durationMilliseconds = durationMilliseconds;
    this.simulation.target = target;
    this.simulation.velocity = 0;
    this.mode = 'bezier';
  }

  step(deltaSeconds: number, timestamp = performance.now()): void {
    if (this.mode === 'spring') {
      this.simulation.step(deltaSeconds);
      if (this.simulation.isSettled) {
        this.simulation.value = this.simulation.target;
        this.simulation.velocity = 0;
        this.mode = 'idle';
      }
    } else if (this.mode === 'bezier') {
      const progress = clampScalar((timestamp - this.startTime) / this.durationMilliseconds, 0, 1);
      this.simulation.value = lerpScalar(this.startValue, this.targetValue, SmoothCollapseCurve(progress));
      if (progress >= 1) {
        this.simulation.velocity = 0;
        this.mode = 'idle';
      }
    }
  }
}
