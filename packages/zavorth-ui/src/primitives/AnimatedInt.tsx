import { useEffect, useRef, useState, type ReactElement } from 'react';
import { SpringSimulation } from '../motion/spring';

export interface AnimatedIntProps {
  readonly value: number;
  readonly responseSeconds?: number | undefined;
  readonly dampingRatio?: number | undefined;
  readonly showDelta?: boolean | undefined;
  readonly format?: ((n: number) => string) | undefined;
  readonly className?: string | undefined;
}

/**
 * Animated integer indicator stepping smoothly between values using RK4 physics simulation.
 */
export function AnimatedInt({
  value,
  responseSeconds = 0.4,
  dampingRatio = 0.75,
  showDelta = false,
  format,
  className,
}: AnimatedIntProps): ReactElement {
  const [displayedValue, setDisplayedValue] = useState(value);
  const simulationRef = useRef<SpringSimulation | null>(null);
  const prevValueRef = useRef(value);

  if (!simulationRef.current) {
    simulationRef.current = new SpringSimulation(value, responseSeconds, dampingRatio);
  }

  useEffect(() => {
    const sim = simulationRef.current;
    if (!sim) return;

    sim.configure(responseSeconds, dampingRatio);
    sim.target = value;
    prevValueRef.current = value;

    let frameId: number;
    let lastTime = performance.now();

    const tick = (): void => {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      sim.step(dt);
      setDisplayedValue(Math.round(sim.value));

      if (!sim.isSettled()) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayedValue(value);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, responseSeconds, dampingRatio]);

  const formatted = format ? format(displayedValue) : displayedValue.toLocaleString();
  const delta = value - prevValueRef.current;
  const deltaPrefix = showDelta && delta > 0 ? '+' : '';

  return (
    <span className={className}>
      {deltaPrefix}
      {formatted}
    </span>
  );
}
