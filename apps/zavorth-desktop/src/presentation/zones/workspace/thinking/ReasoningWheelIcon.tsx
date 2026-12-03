import React from 'react';

export interface ReasoningWheelIconProps {
  readonly isRunning?: boolean;
  readonly isPulse?: boolean;
  readonly size?: number;
  readonly className?: string;
}

export const ReasoningWheelIcon: React.FC<ReasoningWheelIconProps> = ({
  isRunning = true,
  isPulse = false,
  size = 14,
  className = '',
}) => {
  const animClass = isPulse
    ? 'reasoning-gear-snap'
    : isRunning
    ? 'reasoning-gear-running'
    : 'opacity-50';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${animClass} ${className}`}
    >
      {/* 8 Chamfered Spokes in Matte Graphite */}
      <g stroke="var(--zv-alias-surface-canvas)" strokeWidth="2.2" strokeLinejoin="round">
        <path d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z" fill="var(--zv-alias-text-muted)" />
        <path d="M85,47.2 L85,52.8 L15,51.8 L15,48.2 Z" fill="var(--zv-alias-text-muted)" />
        <path
          d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z"
          fill="var(--zv-alias-text-muted)"
          transform="rotate(45 50 50)"
        />
        <path
          d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z"
          fill="var(--zv-alias-text-muted)"
          transform="rotate(135 50 50)"
        />
      </g>

      {/* Structural Rim */}
      <circle cx="50" cy="50" r="24" fill="none" stroke="var(--zv-alias-surface-canvas)" strokeWidth="7.4" />
      <circle cx="50" cy="50" r="24" fill="none" stroke="var(--zv-alias-text-secondary)" strokeWidth="4.6" />
      <circle
        cx="50"
        cy="50"
        r="25.5"
        fill="none"
        stroke="var(--zv-alias-text-primary)"
        strokeWidth="0.7"
        opacity="0.25"
      />

      {/* Center Axle */}
      <circle cx="50" cy="50" r="8.6" fill="var(--zv-alias-text-secondary)" stroke="var(--zv-alias-surface-canvas)" strokeWidth="2" />

      {/* 8 Outer Spheres with Matte Finish */}
      <g fill="var(--zv-alias-text-secondary)" stroke="var(--zv-alias-surface-canvas)" strokeWidth="1.8">
        <circle cx="50" cy="9.5" r="7.2" />
        <circle cx="78.6" cy="21.4" r="7.2" />
        <circle cx="90.5" cy="50" r="7.2" />
        <circle cx="78.6" cy="78.6" r="7.2" />
        <circle cx="50" cy="90.5" r="7.2" />
        <circle cx="21.4" cy="78.6" r="7.2" />
        <circle cx="9.5" cy="50" r="7.2" />
        <circle cx="21.4" cy="21.4" r="7.2" />
      </g>
    </svg>
  );
};
