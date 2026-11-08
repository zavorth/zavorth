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
        {/* Soft atmospheric luminescent bloom */}
        <radialGradient id="aegis-bloom" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#00E88F" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#059669" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#064E3B" stopOpacity="0" />
        </radialGradient>

        {/* 3D Ceramic Spherical Superellipse Body Gradient */}
        <linearGradient id="aegis-body-grad" x1="18%" y1="12%" x2="82%" y2="88%">
          <stop offset="0%" stopColor="#4EEDA4" />
          <stop offset="22%" stopColor="#10B981" />
          <stop offset="68%" stopColor="#059669" />
          <stop offset="100%" stopColor="#023828" />
        </linearGradient>

        {/* Specular Dome (Top-Left 3D Volumetric Sphere Highlight) */}
        <radialGradient id="aegis-specular" cx="34%" cy="26%" r="48%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.68" />
          <stop offset="38%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="78%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Bottom Ambient Bounce Light */}
        <radialGradient id="aegis-bounce" cx="50%" cy="92%" r="42%">
          <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#6EE7B7" stopOpacity="0" />
        </radialGradient>

        {/* Dark Aerospace Visor Plate Gradient */}
        <linearGradient id="aegis-visor-grad" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#02160F" />
          <stop offset="100%" stopColor="#04291E" />
        </linearGradient>

        {/* Glowing Cyber-Optics Core Gradient */}
        <linearGradient id="aegis-eye-core" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="45%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>

        {/* Optic Lens Glow Filter */}
        <filter id="aegis-eye-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Atmospheric Soft Outer Bloom */}
      <circle cx="50" cy="50" r="48" fill="url(#aegis-bloom)" />

      {/* 3D Ceramic Superellipse Body */}
      <rect
        x="12"
        y="12"
        width="76"
        height="76"
        rx="28"
        fill="url(#aegis-body-grad)"
        stroke="#34D399"
        strokeWidth="1.2"
        strokeOpacity="0.7"
      />

      {/* Specular 3D Lighting Dome */}
      <rect
        x="12"
        y="12"
        width="76"
        height="76"
        rx="28"
        fill="url(#aegis-specular)"
      />

      {/* Bottom Rim Ambient Bounce Light */}
      <rect
        x="12"
        y="12"
        width="76"
        height="76"
        rx="28"
        fill="url(#aegis-bounce)"
      />

      {/* Top-Left Crest Rim Arc */}
      <path
        d="M 22 40 C 20 28, 28 20, 40 18"
        stroke="#FFFFFF"
        strokeWidth="1.2"
        strokeOpacity="0.5"
        strokeLinecap="round"
      />

      {/* High-Tech Aerospace Visor Plate Cavity */}
      <rect
        x="23"
        y="34.5"
        width="54"
        height="33"
        rx="13"
        fill="url(#aegis-visor-grad)"
        stroke="#10B981"
        strokeWidth="1.2"
        strokeOpacity="0.55"
      />

      {/* Inner Visor Shadow Seam */}
      <rect
        x="23.5"
        y="35"
        width="53"
        height="32"
        rx="12.5"
        fill="none"
        stroke="#010D09"
        strokeWidth="1"
        strokeOpacity="0.65"
      />

      {/* Visor Glint Curve (Curved Glass Reflection Sheen) */}
      <path
        d="M 28 39 C 40 37, 60 37, 72 39"
        stroke="#FFFFFF"
        strokeWidth="0.85"
        strokeOpacity="0.4"
        strokeLinecap="round"
      />

      {/* Left Stadium Optic Lens */}
      <g filter="url(#aegis-eye-glow)">
        <rect
          x="35"
          y="42.5"
          width="8"
          height="17"
          rx="4"
          fill="url(#aegis-eye-core)"
        />
        {/* Specular Micro-Dots */}
        <circle cx="37.5" cy="46" r="1.4" fill="#FFFFFF" fillOpacity="0.95" />
        <circle cx="39.5" cy="53" r="0.75" fill="#FFFFFF" fillOpacity="0.6" />
      </g>

      {/* Right Stadium Optic Lens */}
      <g filter="url(#aegis-eye-glow)">
        <rect
          x="57"
          y="42.5"
          width="8"
          height="17"
          rx="4"
          fill="url(#aegis-eye-core)"
        />
        {/* Specular Micro-Dots */}
        <circle cx="59.5" cy="46" r="1.4" fill="#FFFFFF" fillOpacity="0.95" />
        <circle cx="61.5" cy="53" r="0.75" fill="#FFFFFF" fillOpacity="0.6" />
      </g>
    </svg>
  )
}
