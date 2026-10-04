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
    const subSteps = Math.max(1, Math.ceil(deltaSeconds / (1 / 240)));
    const stepDuration = deltaSeconds / subSteps;

    for (let stepIndex = 0; stepIndex < subSteps; stepIndex++) {
      const acceleration =
        this.naturalFrequency * this.naturalFrequency * (this.target - this.value) -
        2 * this.dampingRatio * this.naturalFrequency * this.velocity;
      this.velocity += acceleration * stepDuration;
      this.value += this.velocity * stepDuration;
    }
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
