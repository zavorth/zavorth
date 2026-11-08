import { createMemo, type JSX } from "solid-js";
import { fnv1aUtf16 } from "../../../src/shared/fnv1a.ts";

export type MascotMood = "attentive" | "happy" | "thinking" | "blinking" | "curious" | "sleepy";

export interface SovereignMascotAvatarProps {
  readonly entityId?: string;
  readonly agentId?: string;
  readonly size?: number;
  readonly mood?: MascotMood;
  readonly showAntennas?: boolean;
  readonly showVisorGlow?: boolean;
  readonly class?: string;
}

const GREEN_PALETTE_HUES = [148, 152, 156, 160, 164, 168] as const;
const MOOD_VARIATIONS: readonly MascotMood[] = [
  "attentive",
  "happy",
  "thinking",
  "blinking",
  "curious",
  "sleepy",
];

/**
 * Sovereign green creature mascot avatar generator.
 * Procedurally generates the official Zavorth mascot (#34d399 / #10b981 / #059669)
 * with dual glowing antennas, rounded body chassis, cybernetic ear nodes,
 * and dynamic digital visor HUD expressions.
 */
export function SovereignMascotAvatar(props: SovereignMascotAvatarProps): JSX.Element {
  const id = createMemo(() => props.entityId ?? props.agentId ?? "zavorth");

  const mascot = createMemo(() => {
    const rawId = id();
    const seed = fnv1aUtf16(rawId);
    const bgHue = GREEN_PALETTE_HUES[seed % GREEN_PALETTE_HUES.length];
    const bgSat = 52 + ((seed >> 3) % 18);
    const bgLight = 14 + ((seed >> 7) % 9);
    const mood = props.mood ?? MOOD_VARIATIONS[seed % MOOD_VARIATIONS.length];

    // Subtle procedural antenna spread
    const antennaVariance = ((seed >> 2) % 5) - 2;
    const leftTipX = 5.5 + antennaVariance * 0.4;
    const leftTipY = 3.5 + Math.abs(antennaVariance) * 0.25;
    const rightTipX = 26.5 - antennaVariance * 0.4;
    const rightTipY = 3.5 + Math.abs(antennaVariance) * 0.25;

    // Deterministic unique IDs for gradients
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const chassisGradId = `zc-chassis-${safeId}-${seed % 1000}`;
    const visorEyeGradId = `zc-eye-${safeId}-${seed % 1000}`;

    return {
      seed,
      bgFill: `hsl(${bgHue} ${bgSat}% ${bgLight}%)`,
      mood,
      leftTipX,
      leftTipY,
      rightTipX,
      rightTipY,
      chassisGradId,
      visorEyeGradId,
    };
  });

  const showAntennas = () => props.showAntennas !== false;
  const showVisorGlow = () => props.showVisorGlow !== false;

  return (
    <svg
      class={
        props.class
          ? `identity-avatar__agent-face ${props.class}`
          : "identity-avatar__agent-face"
      }
      viewBox="0 0 32 32"
      width={props.size ? `${props.size}px` : "100%"}
      height={props.size ? `${props.size}px` : "100%"}
      aria-hidden="true"
    >
      {/* 1. Base Circular Cybernetic Badge (must be first child element) */}
      <circle cx="16" cy="16" r="16" fill={mascot().bgFill} />

      {/* 2. Gradient Definitions */}
      <defs>
        <linearGradient
          id={mascot().chassisGradId}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stop-color="#34d399" />
          <stop offset="55%" stop-color="#10b981" />
          <stop offset="100%" stop-color="#059669" />
        </linearGradient>
        <linearGradient
          id={mascot().visorEyeGradId}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stop-color="#06b6d4" />
          <stop offset="100%" stop-color="#22d3ee" />
        </linearGradient>
      </defs>

      {/* 3. Curved Dual Antennas with Glowing Cyan Tips */}
      {showAntennas() && (
        <g class="mascot-antennas">
          {/* Left Antenna */}
          <path
            d={`M11 10 Q${mascot().leftTipX + 2.5} ${mascot().leftTipY + 4} ${mascot().leftTipX} ${mascot().leftTipY}`}
            stroke="#10b981"
            stroke-width="1.2"
            stroke-linecap="round"
            fill="none"
          />
          {showVisorGlow() && (
            <circle
              cx={mascot().leftTipX}
              cy={mascot().leftTipY}
              r="2.2"
              fill="#22d3ee"
              opacity="0.3"
            />
          )}
          <circle
            cx={mascot().leftTipX}
            cy={mascot().leftTipY}
            r="1.3"
            fill="#22d3ee"
          />

          {/* Right Antenna */}
          <path
            d={`M21 10 Q${mascot().rightTipX - 2.5} ${mascot().rightTipY + 4} ${mascot().rightTipX} ${mascot().rightTipY}`}
            stroke="#10b981"
            stroke-width="1.2"
            stroke-linecap="round"
            fill="none"
          />
          {showVisorGlow() && (
            <circle
              cx={mascot().rightTipX}
              cy={mascot().rightTipY}
              r="2.2"
              fill="#22d3ee"
              opacity="0.3"
            />
          )}
          <circle
            cx={mascot().rightTipX}
            cy={mascot().rightTipY}
            r="1.3"
            fill="#22d3ee"
          />
        </g>
      )}

      {/* 4. Cybernetic Ear Nodes */}
      <rect x="3.5" y="14.5" width="2" height="5.5" rx="1" fill="#059669" />
      <rect x="26.5" y="14.5" width="2" height="5.5" rx="1" fill="#059669" />

      {/* 5. Rounded Body Chassis */}
      <rect
        x="5.5"
        y="8.5"
        width="21"
        height="18.5"
        rx="7.5"
        fill={`url(#${mascot().chassisGradId})`}
      />

      {/* 6. Digital Visor Plate */}
      <rect x="8.5" y="13" width="15" height="7.5" rx="3.75" fill="#090d16" />

      {/* 7. Visor Expressions / HUD */}
      <g class="mascot-visor-hud">
        {mascot().mood === "attentive" ? (
          <>
            <ellipse
              cx="12.5"
              cy="16.75"
              rx="1.5"
              ry="1.8"
              fill={`url(#${mascot().visorEyeGradId})`}
            />
            <circle cx="13" cy="16.2" r="0.5" fill="#ffffff" opacity="0.9" />
            <ellipse
              cx="19.5"
              cy="16.75"
              rx="1.5"
              ry="1.8"
              fill={`url(#${mascot().visorEyeGradId})`}
            />
            <circle cx="20" cy="16.2" r="0.5" fill="#ffffff" opacity="0.9" />
          </>
        ) : mascot().mood === "happy" ? (
          <>
            <path
              d="M11 17.5 Q12.5 15.2 14 17.5"
              stroke="#22d3ee"
              stroke-width="1.3"
              stroke-linecap="round"
              fill="none"
            />
            <path
              d="M18 17.5 Q19.5 15.2 21 17.5"
              stroke="#22d3ee"
              stroke-width="1.3"
              stroke-linecap="round"
              fill="none"
            />
          </>
        ) : mascot().mood === "thinking" ? (
          <>
            <circle cx="12.5" cy="16.5" r="1.5" fill="#22d3ee" />
            <path
              d="M17.5 16.75 h3.5"
              stroke="#22d3ee"
              stroke-width="1.2"
              stroke-linecap="round"
            />
            <circle cx="19.25" cy="15.2" r="0.6" fill="#06b6d4" />
          </>
        ) : mascot().mood === "blinking" ? (
          <>
            <line
              x1="11"
              y1="16.75"
              x2="14"
              y2="16.75"
              stroke="#22d3ee"
              stroke-width="1.3"
              stroke-linecap="round"
            />
            <line
              x1="18"
              y1="16.75"
              x2="21"
              y2="16.75"
              stroke="#22d3ee"
              stroke-width="1.3"
              stroke-linecap="round"
            />
          </>
        ) : mascot().mood === "curious" ? (
          <>
            <circle
              cx="12"
              cy="16.5"
              r="1.8"
              fill={`url(#${mascot().visorEyeGradId})`}
            />
            <circle cx="12.6" cy="16" r="0.6" fill="#ffffff" opacity="0.9" />
            <ellipse
              cx="19.5"
              cy="16.75"
              rx="1.1"
              ry="1.6"
              fill={`url(#${mascot().visorEyeGradId})`}
            />
            <circle cx="19.8" cy="16.3" r="0.4" fill="#ffffff" opacity="0.8" />
          </>
        ) : (
          /* sleepy */
          <>
            <path
              d="M11 16.5 Q12.5 17.8 14 16.5"
              stroke="#22d3ee"
              stroke-width="1.2"
              stroke-linecap="round"
              fill="none"
            />
            <path
              d="M18 16.5 Q19.5 17.8 21 16.5"
              stroke="#22d3ee"
              stroke-width="1.2"
              stroke-linecap="round"
              fill="none"
            />
          </>
        )}
      </g>

      {/* 8. Thruster Base Glow */}
      <ellipse cx="16" cy="27" rx="3.5" ry="0.9" fill="#22d3ee" opacity="0.8" />
    </svg>
  );
}

/** Legacy alias preserving backward compatibility with agent avatar consumers. */
export const AgentAvatarFace = SovereignMascotAvatar;

/** Named mascot component for UI surfaces. */
export const ZavorthMascot = SovereignMascotAvatar;
