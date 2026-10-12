import React, { useEffect, useRef } from 'react';

export interface ZavorthStitchMeshBackgroundProps {
  pointerX: number;
  pointerY: number;
  isPointerActive: boolean;
  dotSpacing?: number;
  interactionRadius?: number;
  className?: string;
}

interface MeshDot {
  baseX: number;
  baseY: number;
  currentX: number;
  currentY: number;
  vx: number;
  vy: number;
  glow: number;
}

export const ZavorthStitchMeshBackground: React.FC<ZavorthStitchMeshBackgroundProps> = ({
  pointerX,
  pointerY,
  isPointerActive,
  dotSpacing = 28,
  interactionRadius = 140,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const dotsRef = useRef<MeshDot[]>([]);
  const dimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // Store pointer state in ref to avoid re-triggering effects on every frame
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: pointerX,
    y: pointerY,
    active: isPointerActive,
  });

  useEffect(() => {
    pointerRef.current = {
      x: pointerX,
      y: pointerY,
      active: isPointerActive,
    };
  }, [pointerX, pointerY, isPointerActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initGrid = (width: number, height: number) => {
      const dots: MeshDot[] = [];
      const cols = Math.ceil(width / dotSpacing) + 2;
      const rows = Math.ceil(height / dotSpacing) + 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = c * dotSpacing;
          const by = r * dotSpacing;
          dots.push({
            baseX: bx,
            baseY: by,
            currentX: bx,
            currentY: by,
            vx: 0,
            vy: 0,
            glow: 0,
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

    let startTime = performance.now();

    const render = (now: number) => {
      const elapsed = now - startTime;
      const { width, height } = dimensionsRef.current;
      const { x: px, y: py, active: pActive } = pointerRef.current;
      const dots = dotsRef.current;

      ctx.clearRect(0, 0, width, height);

      const spring = 0.08;
      const damping = 0.84;
      const maxForce = 12;

      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];

        // Ambient idle breathing wave
        const idleWave = prefersReducedMotion
          ? 0
          : Math.sin(elapsed * 0.0016 + dot.baseX * 0.012 + dot.baseY * 0.012) * 1.2;

        const targetX = dot.baseX;
        const targetY = dot.baseY + idleWave;

        // Pointer repulsion and illumination (only active when cursor is on the open background)
        if (pActive && !prefersReducedMotion) {
          const dx = dot.currentX - px;
          const dy = dot.currentY - py;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < interactionRadius && dist > 0.001) {
            const proximity = 1 - dist / interactionRadius;
            const force = proximity * proximity * maxForce;
            dot.vx += (dx / dist) * force;
            dot.vy += (dy / dist) * force;
            dot.glow = Math.max(dot.glow, proximity);
          }
        }

        // Decay glow smoothly
        dot.glow *= 0.94;

        // Spring restitution toward equilibrium
        dot.vx = (dot.vx + (targetX - dot.currentX) * spring) * damping;
        dot.vy = (dot.vy + (targetY - dot.currentY) * spring) * damping;
        dot.currentX += dot.vx;
        dot.currentY += dot.vy;

        // Draw dot
        const baseAlpha = 0.14;
        const glowAlpha = Math.min(1, baseAlpha + dot.glow * 0.82);
        const radius = dot.glow > 0.05 ? 1.2 + dot.glow * 1.0 : 1.2;

        ctx.beginPath();
        ctx.arc(dot.currentX, dot.currentY, radius, 0, Math.PI * 2);

        if (dot.glow > 0.08) {
          ctx.fillStyle = `rgba(129, 140, 248, ${glowAlpha})`;
        } else {
          ctx.fillStyle = `rgba(161, 161, 170, ${baseAlpha})`;
        }
        ctx.fill();

        // Draw subtle halo for strongly illuminated dots
        if (dot.glow > 0.3) {
          ctx.beginPath();
          ctx.arc(dot.currentX, dot.currentY, 6 * dot.glow, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(99, 102, 241, ${dot.glow * 0.22})`;
          ctx.fill();
        }
      }

      // Draw interactive mesh connection lattice between nearby glowing points
      if (pActive && !prefersReducedMotion) {
        ctx.lineWidth = 0.75;
        const maxConnDist = dotSpacing * 1.45;

        for (let i = 0; i < dots.length; i++) {
          const d1 = dots[i];
          if (d1.glow < 0.18) continue;

          for (let j = i + 1; j < dots.length; j++) {
            const d2 = dots[j];
            if (d2.glow < 0.18) continue;

            const dx = d1.currentX - d2.currentX;
            const dy = d1.currentY - d2.currentY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < maxConnDist) {
              const alpha = Math.min(d1.glow, d2.glow) * 0.35;
              ctx.beginPath();
              ctx.moveTo(d1.currentX, d1.currentY);
              ctx.lineTo(d2.currentX, d2.currentY);
              ctx.strokeStyle = `rgba(129, 140, 248, ${alpha})`;
              ctx.stroke();
            }
          }
        }
      }

      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);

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
