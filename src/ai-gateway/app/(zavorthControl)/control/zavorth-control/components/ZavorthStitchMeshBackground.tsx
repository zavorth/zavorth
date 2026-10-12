import React, { useEffect, useRef } from 'react';

export interface ZavorthStitchMeshBackgroundProps {
  pointerX: number;
  pointerY: number;
  isPointerActive: boolean;
  dotSpacing?: number;
  interactionRadius?: number;
  className?: string;
}

interface GridDot {
  x: number;
  y: number;
}

/**
 * Authentic Google Stitch Canvas Dot-Grid Background.
 * Renders a crisp, static orthogonal dot grid with hardware-accelerated
 * radial spotlight illumination when hovering over the empty canvas workspace.
 * When the pointer hovers over cards or modals, illumination smoothly fades to zero
 * preserving strict boundary isolation.
 */
export const ZavorthStitchMeshBackground: React.FC<ZavorthStitchMeshBackgroundProps> = ({
  pointerX,
  pointerY,
  isPointerActive,
  dotSpacing = 24,
  interactionRadius = 150,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const dotsRef = useRef<GridDot[]>([]);
  const dimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // Spotlight interpolation state for fluid, natural light motion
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

  // Synchronize incoming pointer coordinates and boundary active state
  useEffect(() => {
    const s = spotlightRef.current;
    s.targetX = pointerX;
    s.targetY = pointerY;
    s.targetIntensity = isPointerActive ? 1 : 0;
    if (isPointerActive && s.intensity < 0.05) {
      // Snap position on re-entry so light doesn't drag across from distant coordinates
      s.currentX = pointerX;
      s.currentY = pointerY;
    }
  }, [pointerX, pointerY, isPointerActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initGrid = (width: number, height: number) => {
      const dots: GridDot[] = [];
      const cols = Math.ceil(width / dotSpacing) + 2;
      const rows = Math.ceil(height / dotSpacing) + 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          dots.push({
            x: c * dotSpacing,
            y: r * dotSpacing,
          });
        }
      }
      dotsRef.current = dots;
    };

    const handleResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;

      const rect = parent.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = rect.width;
      const height = rect.height;

      dimensionsRef.current = { width, height };

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initGrid(width, height);
    };

    handleResize();

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const baseAlpha = 0.12;
    const peakAlpha = 0.88;

    const draw = () => {
      const { width, height } = dimensionsRef.current;
      const dots = dotsRef.current;
      const s = spotlightRef.current;

      // Smooth lerp for spotlight position and intensity
      s.currentX += (s.targetX - s.currentX) * 0.32;
      s.currentY += (s.targetY - s.currentY) * 0.32;
      s.intensity += (s.targetIntensity - s.intensity) * 0.22;

      ctx.clearRect(0, 0, width, height);

      const activeRadius = interactionRadius;
      const activeRadiusSq = activeRadius * activeRadius;
      const currentIntensity = prefersReducedMotion ? 0 : s.intensity;
      const isIlluminating = currentIntensity > 0.01;

      const sx = s.currentX;
      const sy = s.currentY;

      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        let alpha = baseAlpha;
        let radius = 1.15;

        if (isIlluminating) {
          const dx = dot.x - sx;
          const dy = dot.y - sy;
          const distSq = dx * dx + dy * dy;

          if (distSq < activeRadiusSq) {
            const dist = Math.sqrt(distSq);
            const proximity = (1 - dist / activeRadius);
            const factor = proximity * proximity * currentIntensity;
            alpha = baseAlpha + factor * (peakAlpha - baseAlpha);
            radius = 1.15 + factor * 0.35;
          }
        }

        ctx.beginPath();
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.fill();
      }

      animFrameRef.current = requestAnimationFrame(draw);
    };

    animFrameRef.current = requestAnimationFrame(draw);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      resizeObserver.disconnect();
    };
  }, [dotSpacing, interactionRadius]);

  return (
    <canvas
      ref={canvasRef}
      className={`zv-canvas-stitch-mesh ${className || ''}`}
      data-testid="zv-canvas-stitch-mesh"
      aria-hidden="true"
    />
  );
};
