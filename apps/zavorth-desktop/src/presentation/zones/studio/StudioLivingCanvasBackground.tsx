import React, { useEffect, useRef } from 'react';
import { ambientMotionPausedStore } from '@/core/surfaces/ReducedMotionDetector';

export interface StudioLivingCanvasBackgroundProps {
  readonly pointerX?: number | undefined;
  readonly pointerY?: number | undefined;
  readonly isPointerActive?: boolean | undefined;
  readonly dotSpacing?: number | undefined;
  readonly className?: string | undefined;
}

interface GridDot {
  x: number;
  y: number;
}

/**
 * Clean neutral orthogonal dot-grid canvas background with subtle cursor spotlight.
 * Respects light and dark themes via computed CSS colors without floating colored particles.
 */
export const StudioLivingCanvasBackground: React.FC<StudioLivingCanvasBackgroundProps> = ({
  pointerX = 0,
  pointerY = 0,
  isPointerActive = false,
  dotSpacing = 22,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const gridDotsRef = useRef<GridDot[]>([]);
  const dimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  const spotlightRef = useRef<{
    currentX: number;
    currentY: number;
    targetX: number;
    targetY: number;
    intensity: number;
    targetIntensity: number;
  }>({
    currentX: pointerX,
    currentY: pointerY,
    targetX: pointerX,
    targetY: pointerY,
    intensity: isPointerActive ? 1 : 0,
    targetIntensity: isPointerActive ? 1 : 0,
  });

  useEffect(() => {
    const s = spotlightRef.current;
    s.targetX = pointerX;
    s.targetY = pointerY;
    s.targetIntensity = isPointerActive ? 1 : 0;
    if (isPointerActive && s.intensity < 0.05) {
      s.currentX = pointerX;
      s.currentY = pointerY;
    }
  }, [pointerX, pointerY, isPointerActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rebuildGrid = (width: number, height: number): void => {
      dimensionsRef.current = { width, height };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const dots: GridDot[] = [];
      const offsetX = Math.floor((width % dotSpacing) / 2);
      const offsetY = Math.floor((height % dotSpacing) / 2);
      for (let y = offsetY; y < height; y += dotSpacing) {
        for (let x = offsetX; x < width; x += dotSpacing) {
          dots.push({ x, y });
        }
      }
      gridDotsRef.current = dots;
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          rebuildGrid(width, height);
        }
      }
    });
    resizeObserver.observe(canvas);
    rebuildGrid(canvas.clientWidth || 640, canvas.clientHeight || 480);

    const renderFrame = (): void => {
      const { width, height } = dimensionsRef.current;
      ctx.clearRect(0, 0, width, height);

      const isLight =
        document.documentElement.dataset.theme === 'light' ||
        document.documentElement.classList.contains('light');
      const baseRgb = isLight ? '15, 23, 42' : '255, 255, 255';
      const baseAlpha = isLight ? 0.14 : 0.1;

      const s = spotlightRef.current;
      s.currentX += (s.targetX - s.currentX) * 0.14;
      s.currentY += (s.targetY - s.currentY) * 0.14;
      s.intensity += (s.targetIntensity - s.intensity) * 0.12;

      const spotlightRadius = 140;
      const dots = gridDotsRef.current;

      for (let i = 0; i < dots.length; i += 1) {
        const dot = dots[i];
        if (!dot) continue;
        let alpha = baseAlpha;
        let radius = 1;

        if (s.intensity > 0.01) {
          const dx = dot.x - s.currentX;
          const dy = dot.y - s.currentY;
          const distSq = dx * dx + dy * dy;
          if (distSq < spotlightRadius * spotlightRadius) {
            const factor = (1 - Math.sqrt(distSq) / spotlightRadius) * s.intensity;
            alpha += factor * 0.22;
            radius += factor * 0.45;
          }
        }

        ctx.fillStyle = `rgba(${baseRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!ambientMotionPausedStore.get()) {
        animFrameRef.current = window.requestAnimationFrame(renderFrame);
      } else {
        animFrameRef.current = null;
      }
    };

    renderFrame();
    const unsubscribePaused = ambientMotionPausedStore.listen((paused) => {
      if (!paused && animFrameRef.current === null) {
        animFrameRef.current = window.requestAnimationFrame(renderFrame);
      } else if (paused && animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    });

    return () => {
      unsubscribePaused();
      resizeObserver.disconnect();
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [dotSpacing]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 size-full ${className}`}
    />
  );
};
