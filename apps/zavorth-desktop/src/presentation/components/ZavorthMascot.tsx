import React, { useId, useState } from 'react';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface ZavorthMascotProps {
  readonly size?: number;
  readonly className?: string;
  readonly interactive?: boolean;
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
  } catch (error) { rendererLogger.debug('Web Audio unavailable in sandboxed or headless contexts.', error); }
}

export const ZavorthMascot: React.FC<ZavorthMascotProps> = ({
  size = 68,
  className = '',
  interactive = true,
  title = 'Zavorth',
}) => {
  const gradId = useId().replace(/:/g, '');
  const [hopping, setHopping] = useState(false);
  const [petCount, setPetCount] = useState(0);

  const triggerHop = (): void => {
    if (!interactive) return;
    setHopping(true);
    window.setTimeout(() => setHopping(false), 460);
  };

  const handlePet = (): void => {
    if (!interactive) return;
    setPetCount((n) => n + 1);
    playMascotChirp();
    triggerHop();
  };

  return (
    <div
      data-testid="zavorth-mascot"
      data-pet-count={petCount}
      title={title}
      onMouseEnter={triggerHop}
      onClick={handlePet}
      className={`relative inline-flex items-center justify-center select-none ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
    >
      <style>{`
        @keyframes zvMascotFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-2.5px); }
        }
        @keyframes zvMascotHop {
          0% { transform: translateY(0) scale(1, 1); }
          20% { transform: translateY(1px) scale(1.1, 0.9); }
          50% { transform: translateY(-7px) scale(0.94, 1.08); }
          80% { transform: translateY(0.5px) scale(1.06, 0.94); }
          100% { transform: translateY(0) scale(1, 1); }
        }
        @keyframes zvMascotBlink {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.12); }
        }
        @media (prefers-reduced-motion: reduce) {
          .zv-mascot-svg, .zv-mascot-eyes { animation: none !important; }
        }
      `}</style>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        shapeRendering="crispEdges"
        className="zv-mascot-svg filter drop-shadow-[0_4px_12px_var(--zv-alias-glow-success)]"
        style={{
          transformOrigin: '50% 100%',
          animation: hopping
            ? 'zvMascotHop 450ms cubic-bezier(0.22, 1, 0.36, 1) 1'
            : 'zvMascotFloat 3.4s ease-in-out infinite',
        }}
      >
        <defs>
          <linearGradient id={`zavorthGreenGrad-${gradId}`} x1="64" y1="64" x2="448" y2="448" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--zv-alias-success-bright, #4ade80)" />
            <stop offset="50%" stopColor="var(--zv-alias-success-solid, #22c55e)" />
            <stop offset="100%" stopColor="var(--zv-alias-success-deep, #16a34a)" />
          </linearGradient>
        </defs>

        {/* Top Antennas */}
        <rect x="128" y="64" width="64" height="128" fill={`url(#zavorthGreenGrad-${gradId})`} />
        <rect x="320" y="64" width="64" height="128" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Central Bridge */}
        <rect x="192" y="192" width="128" height="64" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Main Head & Upper Body */}
        <rect x="64" y="192" width="384" height="128" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Lateral Arms */}
        <rect x="0" y="256" width="64" height="64" fill={`url(#zavorthGreenGrad-${gradId})`} />
        <rect x="448" y="256" width="64" height="64" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Lower Torso */}
        <rect x="64" y="320" width="384" height="96" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Legs / Feet */}
        <rect x="128" y="416" width="96" height="64" fill={`url(#zavorthGreenGrad-${gradId})`} />
        <rect x="288" y="416" width="96" height="64" fill={`url(#zavorthGreenGrad-${gradId})`} />

        {/* Blinking Eyes */}
        <g
          className="zv-mascot-eyes"
          style={{
            transformOrigin: '256px 272px',
            animation: 'zvMascotBlink 4.6s ease-in-out infinite',
          }}
        >
          <rect x="160" y="240" width="32" height="64" fill="var(--zv-alias-surface-code, #09090b)" />
          <rect x="320" y="240" width="32" height="64" fill="var(--zv-alias-surface-code, #09090b)" />
        </g>
      </svg>
    </div>
  );
};
