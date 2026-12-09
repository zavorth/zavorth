import React, { useEffect, useRef } from 'react';
import { AegisOrbBot } from '../../../../../../packages/mascot-engine/src/index';

export interface AegisCanvasMascotProps {
  readonly className?: string;
  readonly size?: number;
}

/**
 * Live 3D Aegis Sentinel mascot rendered on canvas with natural gaze tracking
 * and gentle zero-G levitation for the conversational onboarding experience.
 */
export const AegisCanvasMascot: React.FC<AegisCanvasMascotProps> = ({
  className = '',
  size = 56,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    let engine: AegisOrbBot;
    try {
      engine = new AegisOrbBot(canvas);
      engine.isMini = true;
      engine.setState('idle', true);
    } catch {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      engine.tg.yaw = Math.sin(elapsed * 1.4) * 0.35;
      engine.tg.pitch = Math.cos(elapsed * 1.1) * 0.18;
      engine.tg.tilt = Math.sin(elapsed * 0.9) * 0.08;
      engine.update(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      engine.draw(ctx, size, size);
      rafId = requestAnimationFrame(loop);
    };

    // Draw initial frame synchronously so headless/static captures see the mascot immediately
    engine.update(0.016);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    engine.draw(ctx, size, size);

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="aegis-canvas-mascot"
      style={{ width: `${size}px`, height: `${size}px` }}
      className={`block shrink-0 ${className}`}
    />
  );
};
