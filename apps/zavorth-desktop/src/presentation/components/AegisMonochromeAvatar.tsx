import React, { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  AegisOrbBot,
  ZAVORTH_ORB_SKINS,
} from '../../../../../packages/mascot-engine/src/index';
import {
  chatMascotSkinStore,
  type ChatMascotSkin,
} from '../../core/settings/DomainRuntimeConsumers';

export interface AegisMonochromeAvatarProps {
  readonly size?: number;
  readonly active?: boolean;
  readonly exiting?: boolean;
  readonly skinOverride?: ChatMascotSkin;
  readonly className?: string;
}

/**
 * 3D Aegis Orb mascot avatar for main-chat assistant replies.
 * Respects `chatMascotSkinStore` (defaulting to monochrome studio B&W), animates smoothly
 * while generating (`active = true`), and plays a clean exit fade/shrink when `exiting = true`.
 */
export const AegisMonochromeAvatar: React.FC<AegisMonochromeAvatarProps> = ({
  size = 26,
  active = false,
  exiting = false,
  skinOverride,
  className = '',
}) => {
  const storedSkin = useStore(chatMascotSkinStore);
  const resolvedSkin = skinOverride ?? storedSkin;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AegisOrbBot | null>(null);

  useEffect(() => {
    if (resolvedSkin === 'hidden') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engineDiameter = Math.round(size / 0.62);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(engineDiameter * dpr);
    canvas.height = Math.round(engineDiameter * dpr);
    canvas.style.width = `${engineDiameter}px`;
    canvas.style.height = `${engineDiameter}px`;

    let engine = engineRef.current;
    if (!engine) {
      engine = new AegisOrbBot(canvas);
      engine.isMini = true;
      engineRef.current = engine;
    }

    const orbSkin = ZAVORTH_ORB_SKINS[resolvedSkin] ?? ZAVORTH_ORB_SKINS.monochrome;
    engine.setSkinDefinition(orbSkin);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = (dt: number): void => {
      if (!engineRef.current) return;
      if (resolvedSkin === 'monochrome') {
        engineRef.current.colT = [255, 255, 255];
      }
      engineRef.current.update(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, engineDiameter, engineDiameter);
      engineRef.current.draw(ctx, engineDiameter, engineDiameter);
    };

    if (!active && !exiting) {
      engine.setState('idle', true);
      renderFrame(0.016);
      renderFrame(0.016);
      return;
    }

    engine.setState(exiting ? 'finished' : 'thinking', true);
    renderFrame(0.016);
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let nextBlinkAt = 0.8;

    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;
      if (engineRef.current && !exiting) {
        engineRef.current.tg.yaw = Math.sin(elapsed * 2.4) * 0.65;
        engineRef.current.tg.pitch = Math.cos(elapsed * 1.7) * 0.32;
        engineRef.current.tg.tilt = Math.sin(elapsed * 2.1) * 0.14;
        if (elapsed >= nextBlinkAt) {
          engineRef.current.blink();
          nextBlinkAt = elapsed + 1.8;
        }
      }
      renderFrame(dt);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [size, active, exiting, resolvedSkin]);

  if (resolvedSkin === 'hidden') return null;

  return (
    <span
      data-testid="aegis-monochrome-avatar"
      data-active={active ? 'true' : 'false'}
      data-exiting={exiting ? 'true' : 'false'}
      data-skin={resolvedSkin}
      className={`relative inline-flex items-center justify-center overflow-visible select-none shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes zvAegisChatBob {
          0%, 100% { transform: translateY(0px) rotate(0deg) scale(1); }
          30% { transform: translateY(-3px) rotate(-3deg) scale(1.05); }
          70% { transform: translateY(1px) rotate(3deg) scale(0.97); }
        }
        @keyframes zvAegisExit {
          0% { transform: scale(1) translateY(0px); opacity: 1; }
          100% { transform: scale(0.45) translateY(-4px); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .zv-aegis-chat-canvas { animation: none !important; }
        }
      `}</style>
      <canvas
        ref={canvasRef}
        className="zv-aegis-chat-canvas pointer-events-none block"
        style={{
          filter: resolvedSkin === 'monochrome' ? 'grayscale(1) contrast(1.1)' : 'none',
          animation: exiting
            ? 'zvAegisExit 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards'
            : active
              ? 'zvAegisChatBob 1.3s ease-in-out infinite'
              : 'none',
        }}
      />
    </span>
  );
};
