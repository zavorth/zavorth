import React, { useEffect, useRef, useState } from 'react';
import { MascotAnimator } from './mascot/mascotAnimator';
import { drawMascot } from './mascot/mascotCanvas';
import {
  mascotPalette,
  staticMascotPose,
  type MascotMood,
} from './mascot/mascotPose';

export interface ZavorthMascotProps {
  readonly size?: number;
  readonly className?: string;
  readonly interactive?: boolean;
  readonly mood?: MascotMood;
  readonly title?: string;
}

function playMascotChirp(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { readonly webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 220);
  } catch {
    // Web Audio unavailable in headless environments.
  }
}

function isLightDocumentTheme(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-zv-mode') === 'light';
}

export const ZavorthMascot: React.FC<ZavorthMascotProps> = ({
  size = 68,
  className = '',
  interactive = true,
  mood = 'idle',
  title = 'Zavorth',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animatorRef = useRef<MascotAnimator | null>(null);
  const [petCount, setPetCount] = useState(0);

  if (!animatorRef.current) {
    animatorRef.current = new MascotAnimator();
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const animator = animatorRef.current;
    if (!canvas || !animator || typeof Path2D === 'undefined') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawCurrent = (timeSec: number): void => {
      const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
      const pixelSize = Math.round(size * pixelRatio);
      if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
        canvas.width = pixelSize;
        canvas.height = pixelSize;
      }
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const pose = reducedMotion ? staticMascotPose(mood) : animator.poseAt(timeSec);
      drawMascot(pose, mascotPalette(isLightDocumentTheme()), ctx, size);
      canvas.style.transform = reducedMotion
        ? 'none'
        : `translate3d(0, ${(pose.floatOffset * size) / 120}px, 0)`;
    };

    animator.setMood(mood, performance.now() / 1_000);
    drawCurrent(performance.now() / 1_000);

    if (reducedMotion) return;

    let rafId = 0;
    const renderFrame = (ts: number): void => {
      rafId = 0;
      if (document.visibilityState === 'visible') {
        drawCurrent(ts / 1_000);
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mood, size]);

  useEffect(() => {
    if (!interactive || typeof window === 'undefined') return;
    const handlePointerMove = (event: PointerEvent): void => {
      const canvas = canvasRef.current;
      const animator = animatorRef.current;
      if (!canvas || !animator) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (event.clientX - cx) / Math.max(160, rect.width * 2);
      const dy = (event.clientY - cy) / Math.max(160, rect.height * 2);
      animator.setPointerGaze({ x: dx, y: dy });
    };
    const handlePointerLeave = (): void => {
      animatorRef.current?.setPointerGaze(null);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [interactive]);

  const handlePet = (): void => {
    if (!interactive) return;
    setPetCount((n) => n + 1);
    playMascotChirp();
    animatorRef.current?.triggerGesture('hop', performance.now() / 1_000);
  };

  return (
    <div
      data-testid="zavorth-mascot"
      data-pet-count={petCount}
      data-mascot-mood={mood}
      title={title}
      onClick={handlePet}
      onMouseEnter={() =>
        interactive && animatorRef.current?.triggerGesture('wave', performance.now() / 1_000)
      }
      className={`relative inline-flex items-center justify-center select-none ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        data-testid="zavorth-mascot-canvas"
        width={size}
        height={size}
        style={{ width: size, height: size, display: 'block' }}
        aria-label={title}
      />
    </div>
  );
};
