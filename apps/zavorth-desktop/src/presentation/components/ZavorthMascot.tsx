import React from 'react';

export interface ZavorthMascotProps {
  readonly size?: number;
  readonly className?: string;
}

export const ZavorthMascot: React.FC<ZavorthMascotProps> = ({ size = 68, className = '' }) => {
  return (
    <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        shapeRendering="crispEdges"
        className="filter drop-shadow-[0_8px_24px_var(--zv-alias-glow-success)] transition-transform hover:scale-105 duration-200"
      >
        <defs>
          <linearGradient id="zavorthGreenGrad" x1="64" y1="64" x2="448" y2="448" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--zv-alias-success-bright)" />
            <stop offset="50%" stopColor="var(--zv-alias-success-solid)" />
            <stop offset="100%" stopColor="var(--zv-alias-success-deep)" />
          </linearGradient>
        </defs>

        {/* Top Antennas */}
        <rect x="128" y="64" width="64" height="128" fill="url(#zavorthGreenGrad)" />
        <rect x="320" y="64" width="64" height="128" fill="url(#zavorthGreenGrad)" />

        {/* Central Bridge */}
        <rect x="192" y="192" width="128" height="64" fill="url(#zavorthGreenGrad)" />

        {/* Main Head & Upper Body */}
        <rect x="64" y="192" width="384" height="128" fill="url(#zavorthGreenGrad)" />

        {/* Lateral Arms */}
        <rect x="0" y="256" width="64" height="64" fill="url(#zavorthGreenGrad)" />
        <rect x="448" y="256" width="64" height="64" fill="url(#zavorthGreenGrad)" />

        {/* Lower Torso */}
        <rect x="64" y="320" width="384" height="96" fill="url(#zavorthGreenGrad)" />

        {/* Legs / Feet */}
        <rect x="128" y="416" width="96" height="64" fill="url(#zavorthGreenGrad)" />
        <rect x="288" y="416" width="96" height="64" fill="url(#zavorthGreenGrad)" />

        {/* Eyes (Crisp Dark Cutouts) */}
        <rect x="160" y="240" width="32" height="64" fill="var(--zv-alias-surface-code)" />
        <rect x="320" y="240" width="32" height="64" fill="var(--zv-alias-surface-code)" />
      </svg>
    </div>
  );
};
