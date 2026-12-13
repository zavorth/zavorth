import React, { useEffect, useRef } from 'react';
import { AegisOrbBot } from '../../../../../../packages/mascot-engine/src/index';
import { readStoredSkinDeck } from '@/app/island/domain/DockStateStore';

export interface AegisCanvasMascotProps {
  readonly className?: string;
  readonly size?: number;
  readonly mood?: 'idle' | 'happy';
}

/**
 * Live 3D Aegis Sentinel mascot rendered on canvas with natural gaze tracking
 * and gentle zero-G levitation for onboarding and celebratory surfaces.
 */
export const AegisCanvasMascot: React.FC<AegisCanvasMascotProps> = ({
  className = '',
  size = 56,
  mood = 'idle',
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
      engine.isMini = mood !== 'happy';
      engine.setSkinDefinition(readStoredSkinDeck());
      engine.setState('idle', true);
      if (mood === 'happy') {
        engine.emote('happy', 1900);
        engine.emit('star', 3);
      }
    } catch {
      return;
    }

    const emoteTimer =
      mood === 'happy'
        ? window.setInterval(() => {
            engine.emote('happy', 1900);
          }, 1900)
        : null;

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let pointerActiveUntil = 0;
    let pointerYaw = 0;
    let pointerPitch = 0;

    const handlePointerMove = (event: PointerEvent): void => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (event.clientX - cx) / Math.max(window.innerWidth * 0.42, 240);
      const dy = (event.clientY - cy) / Math.max(window.innerHeight * 0.42, 240);
      pointerYaw = Math.max(-0.85, Math.min(0.85, dx * 0.85));
      pointerPitch = Math.max(-0.55, Math.min(0.55, dy * 0.55));
      pointerActiveUntil = performance.now() + 3500;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (now < pointerActiveUntil) {
        engine.tg.yaw += (pointerYaw - engine.tg.yaw) * 0.14;
        engine.tg.pitch += (pointerPitch - engine.tg.pitch) * 0.14;
        engine.tg.tilt += (-pointerYaw * 0.12 - engine.tg.tilt) * 0.1;
      } else if (mood === 'happy') {
        engine.tg.yaw = Math.sin(elapsed * 2.4) * 0.36;
        engine.tg.pitch = Math.cos(elapsed * 2.0) * 0.2;
        engine.tg.tilt = Math.sin(elapsed * 2.6) * 0.12;
      } else {
        engine.tg.yaw = Math.sin(elapsed * 1.2) * 0.28;
        engine.tg.pitch = Math.cos(elapsed * 0.95) * 0.14;
        engine.tg.tilt = Math.sin(elapsed * 0.8) * 0.06;
      }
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
    return () => {
      cancelAnimationFrame(rafId);
      if (emoteTimer !== null) {
        window.clearInterval(emoteTimer);
      }
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [size, mood]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="aegis-canvas-mascot"
      style={{ width: `${size}px`, height: `${size}px` }}
      className={`block shrink-0 ${className}`}
    />
  );
};
