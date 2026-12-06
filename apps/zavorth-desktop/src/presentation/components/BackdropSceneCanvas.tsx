import React, { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  activeThemeModStore,
  themeReactionBurstStore,
} from '@/core/theme/CustomThemeBus';
import { ambientMotionPausedStore } from '@/core/surfaces/ReducedMotionDetector';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
}

const CONFETTI_COLORS = ['#8b7cf6', '#38bdf8', '#f59e0b', '#10b981', '#ec4899'];

/**
 * Renders declarative Theme Mod animated backdrops (particles, aurora, gradient, dot-grid)
 * and transient session-event reactions (confetti, shimmer, pulse) behind workspace chrome.
 * Automatically pauses animation loops when ambientMotionPausedStore is active.
 */
export const BackdropSceneCanvas: React.FC = () => {
  const activeMod = useStore(activeThemeModStore);
  const reactionBurst = useStore(themeReactionBurstStore);
  const ambientPaused = useStore(ambientMotionPausedStore);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRef = useRef<ConfettiPiece[]>([]);
  const pulseUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!reactionBurst || ambientPaused) return;
    const canvas = canvasRef.current;
    const width = canvas?.clientWidth || window.innerWidth || 1280;
    const height = canvas?.clientHeight || window.innerHeight || 800;

    if (reactionBurst.reaction === 'confetti') {
      const pieces: ConfettiPiece[] = [];
      for (let i = 0; i < 48; i += 1) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
        const speed = 3 + Math.random() * 5;
        pieces.push({
          x: width * (0.25 + Math.random() * 0.5),
          y: height * 0.65,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
          size: 3 + Math.random() * 4,
          life: 1,
        });
      }
      confettiRef.current = pieces;
    } else if (reactionBurst.reaction !== 'none') {
      pulseUntilRef.current = performance.now() + 950;
    }
  }, [reactionBurst, ambientPaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const kind = activeMod?.backdrop.kind ?? 'none';
    const hasReaction = confettiRef.current.length > 0 || pulseUntilRef.current > performance.now();
    if (kind === 'none' && !hasReaction) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const density = activeMod?.backdrop.density ?? 1;
    const speed = activeMod?.backdrop.speed ?? 1;
    const particleCount = Math.round(36 * density);
    const particles: Particle[] = Array.from({ length: particleCount }, () => ({
      x: Math.random() * (canvas.clientWidth || 1280),
      y: Math.random() * (canvas.clientHeight || 800),
      vx: (Math.random() - 0.5) * 0.35 * speed,
      vy: (-0.15 - Math.random() * 0.35) * speed,
      radius: 1 + Math.random() * 2,
      alpha: 0.16 + Math.random() * 0.3,
    }));

    let rafId = 0;
    let t = 0;

    const draw = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const primary = activeMod?.backdrop.primaryColor ?? '#8b7cf6';
      const secondary = activeMod?.backdrop.secondaryColor ?? '#38bdf8';

      if (kind === 'gradient' || kind === 'aurora') {
        const shift = kind === 'aurora' ? Math.sin(t * 0.012 * speed) * 0.18 : 0;
        const grad = ctx.createRadialGradient(
          w * (0.3 + shift),
          h * 0.25,
          20,
          w * 0.5,
          h * 0.5,
          Math.max(w, h) * 0.75,
        );
        grad.addColorStop(0, `${primary}28`);
        grad.addColorStop(0.5, `${secondary}18`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (kind === 'dot-grid') {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
        const step = 28;
        for (let x = step / 2; x < w; x += step) {
          for (let y = step / 2; y < h; y += step) {
            ctx.fillRect(x, y, 1.2, 1.2);
          }
        }
      }

      if (kind === 'particles') {
        for (const p of particles) {
          if (!ambientPaused) {
            p.x += p.vx;
            p.y += p.vy;
            if (p.y < -8) p.y = h + 8;
            if (p.x < -8) p.x = w + 8;
            if (p.x > w + 8) p.x = -8;
          }
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      if (confettiRef.current.length > 0) {
        const nextConfetti: ConfettiPiece[] = [];
        for (const c of confettiRef.current) {
          c.x += c.vx;
          c.y += c.vy;
          c.vy += 0.14;
          c.life -= 0.018;
          if (c.life > 0) {
            ctx.globalAlpha = Math.max(0, c.life);
            ctx.fillStyle = c.color;
            ctx.fillRect(c.x, c.y, c.size, c.size);
            nextConfetti.push(c);
          }
        }
        ctx.globalAlpha = 1;
        confettiRef.current = nextConfetti;
      }

      const now = performance.now();
      if (pulseUntilRef.current > now) {
        const remaining = (pulseUntilRef.current - now) / 950;
        ctx.globalAlpha = remaining * 0.22;
        ctx.fillStyle = primary;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      t += 1;
      const keepRunning =
        !ambientPaused &&
        (kind === 'particles' ||
          kind === 'aurora' ||
          confettiRef.current.length > 0 ||
          pulseUntilRef.current > now);
      if (keepRunning) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [activeMod, reactionBurst, ambientPaused]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="theme-mod-backdrop-canvas"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 size-full"
    />
  );
};
