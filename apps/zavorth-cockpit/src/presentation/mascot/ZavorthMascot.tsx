import React from 'react';

export type MascotMood = 'idle' | 'thinking' | 'streaming' | 'approval_needed' | 'error';

interface ZavorthMascotProps {
  readonly mood?: MascotMood;
  readonly size?: number;
  readonly className?: string;
  readonly onClick?: () => void;
}

export const ZavorthMascot: React.FC<ZavorthMascotProps> = ({
  mood = 'idle',
  size = 36,
  className = '',
  onClick,
}) => {
  const isPulsing = mood === 'thinking' || mood === 'streaming';
  const isAlert = mood === 'approval_needed';
  const isError = mood === 'error';

  const eyeColor = isError ? '#ef4444' : isAlert ? '#f59e0b' : '#e6fffa';
  const eyeIrisColor = isError ? '#991b1b' : isAlert ? '#b45309' : '#047857';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={`Zavorth Sovereign Mascot (${mood})`}
      className={`relative inline-flex items-center justify-center select-none ${
        onClick ? 'cursor-pointer hover:scale-105 active:scale-95' : ''
      } transition-transform duration-200 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="-32 16 576 480"
        xmlns="http://www.w3.org/2000/svg"
        shapeRendering="crispEdges"
        className={`w-full h-full transition-all duration-300 ${
          isPulsing ? 'animate-pulse drop-shadow-[0_0_12px_rgba(16,185,129,0.6)]' : ''
        } ${isAlert ? 'drop-shadow-[0_0_12px_rgba(245,158,11,0.6)]' : ''}`}
      >
        <defs>
          <linearGradient id="zavorthBodyGreen" x1="64" y1="64" x2="448" y2="448" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00e88f" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <filter id="zavorthEyeGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Top Antennae with subtle wobble class */}
        <rect x="128" y="64" width="64" height="128" fill="url(#zavorthBodyGreen)" />
        <rect x="320" y="64" width="64" height="128" fill="url(#zavorthBodyGreen)" />

        {/* Head Center Bridge */}
        <rect x="192" y="192" width="128" height="64" fill="url(#zavorthBodyGreen)" />

        {/* Main Sovereign Torso */}
        <rect x="64" y="192" width="384" height="128" fill="url(#zavorthBodyGreen)" />

        {/* Lateral Flanking Arms */}
        <rect x="0" y="256" width="64" height="64" fill="url(#zavorthBodyGreen)" />
        <rect x="448" y="256" width="64" height="64" fill="url(#zavorthBodyGreen)" />

        {/* Lower Torso Body */}
        <rect x="64" y="320" width="384" height="96" fill="url(#zavorthBodyGreen)" />

        {/* Base Legs */}
        <rect x="128" y="416" width="96" height="64" fill="url(#zavorthBodyGreen)" />
        <rect x="288" y="416" width="96" height="64" fill="url(#zavorthBodyGreen)" />

        {/* Expressive Glowing Eyes */}
        <rect x="160" y="240" width="32" height="64" fill={eyeColor} filter="url(#zavorthEyeGlow)" />
        <rect x="320" y="240" width="32" height="64" fill={eyeColor} filter="url(#zavorthEyeGlow)" />
        <rect x="160" y="256" width="32" height="32" fill={eyeIrisColor} />
        <rect x="320" y="256" width="32" height="32" fill={eyeIrisColor} />
      </svg>
    </div>
  );
};
