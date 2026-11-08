import type { SVGProps } from 'react'

/**
 * Aegis Sentinel — The Official Sovereign AI Sentinel Mascot for Zavorth.
 * Procedurally structured 3D superellipse orb with multi-layer emerald optics,
 * dark aerospace visor plate, and subtle ambient luminescent bloom.
 */
export function AegisSentinelMascot({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Aegis Sentinel Mascot"
      {...props}
    >
      <defs>
        {/* Ambient atmospheric halo */}
        <radialGradient id="aegis-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#00E88F" stopOpacity="0.45" />
          <stop offset="65%" stopColor="#059669" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#064E3B" stopOpacity="0" />
        </radialGradient>

        {/* 3D Superellipse Body Gradient */}
        <linearGradient id="aegis-body" x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="25%" stopColor="#10B981" />
          <stop offset="70%" stopColor="#059669" />
          <stop offset="100%" stopColor="#044332" />
        </linearGradient>

        {/* Specular Core Highlight */}
        <radialGradient id="aegis-specular" cx="36%" cy="28%" r="45%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="40%" stopColor="#FFFFFF" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Aerospace Glass Visor Plate */}
        <linearGradient id="aegis-visor" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#021D16" />
          <stop offset="100%" stopColor="#06382B" />
        </linearGradient>

        {/* Lens Optics Glow Filter */}
        <filter id="aegis-lens-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Atmospheric Soft Outer Bloom */}
      <circle cx="50" cy="50" r="46" fill="url(#aegis-halo)" />

      {/* Primary Spherical Superellipse Body */}
      <rect
        x="12"
        y="12"
        width="76"
        height="76"
        rx="26"
        fill="url(#aegis-body)"
        stroke="#34D399"
        strokeWidth="1.2"
        strokeOpacity="0.75"
      />

      {/* Specular Lighting Dome */}
      <rect
        x="12"
        y="12"
        width="76"
        height="76"
        rx="26"
        fill="url(#aegis-specular)"
      />

      {/* High-Tech Aerospace Visor Plate */}
      <rect
        x="23"
        y="33"
        width="54"
        height="34"
        rx="12"
        fill="url(#aegis-visor)"
        stroke="#10B981"
        strokeWidth="1.2"
        strokeOpacity="0.5"
      />

      {/* Visor Glint Line (Subtle Glass Reflection) */}
      <path
        d="M28 37 C 42 35, 58 35, 72 37"
        stroke="#FFFFFF"
        strokeWidth="0.8"
        strokeOpacity="0.35"
        strokeLinecap="round"
      />

      {/* Left Stadium Optic Lens */}
      <g filter="url(#aegis-lens-glow)">
        <rect
          x="35"
          y="42"
          width="7"
          height="16"
          rx="3.5"
          fill="#34D399"
        />
        {/* Specular Micro-Dot */}
        <circle cx="37" cy="46" r="1.3" fill="#FFFFFF" fillOpacity="0.9" />
      </g>

      {/* Right Stadium Optic Lens */}
      <g filter="url(#aegis-lens-glow)">
        <rect
          x="58"
          y="42"
          width="7"
          height="16"
          rx="3.5"
          fill="#34D399"
        />
        {/* Specular Micro-Dot */}
        <circle cx="60" cy="46" r="1.3" fill="#FFFFFF" fillOpacity="0.9" />
      </g>
    </svg>
  )
}
