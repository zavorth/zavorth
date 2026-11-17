import React, { useEffect, useRef } from 'react';

export interface StudioLivingCanvasBackgroundProps {
  readonly pointerX?: number | undefined;
  readonly pointerY?: number | undefined;
  readonly isPointerActive?: boolean | undefined;
  readonly dotSpacing?: number | undefined;
  readonly particleCount?: number | undefined;
  readonly className?: string | undefined;
}

interface FloatingBokehDot {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  phase: number;
  wobbleSpeed: number;
  wobbleAmp: number;
  color: string;
  baseAlpha: number;
  alphaPhase: number;
}

interface GridDot {
  x: number;
  y: number;
}

const PALETTE = [
  'rgba(99, 102, 241, ',   // Indigo / Accent
  'rgba(168, 85, 247, ',   // Purple
  'rgba(56, 189, 248, ',   // Sky blue
  'rgba(16, 185, 129, ',   // Emerald
  'rgba(245, 158, 11, ',   // Amber
];

/**
 * Authentic Living Studio Canvas Background.
 *
 * Combines an interactive orthogonal dot-grid with subtle spotlight illumination
 * and floating bokeh particles ("bolinhas de fundo") drifting upwards with organic
 * harmonic oscillation, creating the signature living canvas aesthetic.
 */
export const StudioLivingCanvasBackground: React.FC<StudioLivingCanvasBackgroundProps> = ({
  pointerX = 0,
  pointerY = 0,
  isPointerActive = false,
  dotSpacing = 24,
  particleCount = 38,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const gridDotsRef = useRef<GridDot[]>([]);
  const particlesRef = useRef<FloatingBokehDot[]>([]);
  const dimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // Spotlight interpolation state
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

  // Sync incoming pointer coordinates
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
      gridDotsRef.current = dots;
    };

    const initParticles = (width: number, height: number) => {
      const particles: FloatingBokehDot[] = [];
      for (let i = 0; i < particleCount; i++) {
        const colorPrefix = PALETTE[i % PALETTE.length]!;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: 1.5 + Math.random() * 3.5,
          vx: (Math.random() - 0.5) * 0.15,
          vy: -(0.18 + Math.random() * 0.35), // Drifts gently upwards
          phase: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.015 + Math.random() * 0.02,
          wobbleAmp: 0.35 + Math.random() * 0.65,
          color: colorPrefix,
          baseAlpha: 0.15 + Math.random() * 0.35,
          alphaPhase: Math.random() * Math.PI * 2,
        });
      }
      particlesRef.current = particles;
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
      if (particlesRef.current.length === 0) {
        initParticles(width, height);
      }
    };

    handleResize();

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const baseAlpha = 0.08;
    const peakAlpha = 0.75;
    const activeRadius = 180;
    const activeRadiusSq = activeRadius * activeRadius;

    let lastTime = performance.now();

    const render = (time: number) => {
      const delta = Math.min((time - lastTime) / 16.667, 2.5);
      lastTime = time;

      const { width, height } = dimensionsRef.current;
      if (width === 0 || height === 0) {
        animFrameRef.current = requestAnimationFrame(render);
        return;
      }

      const gridDots = gridDotsRef.current;
      const particles = particlesRef.current;
      const s = spotlightRef.current;

      // Smooth lerp for spotlight
      s.currentX += (s.targetX - s.currentX) * 0.25;
      s.currentY += (s.targetY - s.currentY) * 0.25;
      s.intensity += (s.targetIntensity - s.intensity) * 0.18;

      ctx.clearRect(0, 0, width, height);

      // 1. Draw Static Dot-Grid with Spotlight
      const sx = s.currentX;
      const sy = s.currentY;
      const currentIntensity = prefersReducedMotion ? 0 : s.intensity;
      const isIlluminating = currentIntensity > 0.01;

      for (let i = 0; i < gridDots.length; i++) {
        const dot = gridDots[i]!;
        let alpha = baseAlpha;
        let radius = 1.0;

        if (isIlluminating) {
          const dx = dot.x - sx;
          const dy = dot.y - sy;
          const distSq = dx * dx + dy * dy;

          if (distSq < activeRadiusSq) {
            const dist = Math.sqrt(distSq);
            const proximity = 1 - dist / activeRadius;
            const factor = proximity * proximity * currentIntensity;
            alpha = baseAlpha + factor * (peakAlpha - baseAlpha);
            radius = 1.0 + factor * 0.6;
          }
        }

        ctx.beginPath();
        ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // 2. Draw Floating Bokeh Dots ("Bolinhas de Fundo")
      if (!prefersReducedMotion) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i]!;

          // Drift upwards & harmonic sinusoidal wobble
          p.phase += p.wobbleSpeed * delta;
          p.alphaPhase += 0.02 * delta;
          p.x += (p.vx + Math.sin(p.phase) * p.wobbleAmp) * delta;
          p.y += p.vy * delta;

          // Recycle particle when it exits top or sides
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          } else if (p.x < -10) {
            p.x = width + 10;
          } else if (p.x > width + 10) {
            p.x = -10;
          }

          // Dynamic pulsing alpha
          const dynamicAlpha =
            p.baseAlpha * (0.7 + 0.3 * Math.sin(p.alphaPhase));

          // Soft bokeh outer glow
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `${p.color}${(dynamicAlpha * 0.25).toFixed(3)})`;
          ctx.fill();

          // Crisp glowing particle core
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = `${p.color}${dynamicAlpha.toFixed(3)})`;
          ctx.fill();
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
  }, [dotSpacing, particleCount]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 pointer-events-none select-none z-0 ${className}`}
      data-testid="studio-living-canvas-background"
      aria-hidden="true"
    />
  );
};
