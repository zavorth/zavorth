import React, { useMemo } from 'react';

export type AIOrbState = 'idle' | 'listening' | 'thinking' | 'working' | 'done' | 'error';

export interface OrbPaletteConfig {
  readonly bg?: string | undefined;
  readonly c1: string;
  readonly c2: string;
  readonly c3: string;
  readonly c4: string;
}

/**
 * 8 Curated dynamic mesh palettes aligned with OpenBot / CopilotKit family:
 * Mint, Periwinkle Grok, Indigo, Sky Cyan, Sunset Amber, Rose Coral, Lilac Neon, and Aurora Teal.
 */
export const ORB_PALETTES = [
  // 0: Mint / Emerald
  { c1: '#23d5a2', c2: '#1fbf92', c3: '#7480f1', c4: '#85ecce' },
  // 1: Grok Periwinkle / Electric Blue
  { c1: '#8dc1f1', c2: '#686fdf', c3: '#4b4fb8', c4: '#a9aef8' },
  // 2: Deep Indigo Violet
  { c1: '#7480f1', c2: '#686fdf', c3: '#5d67ee', c4: '#a9aef8' },
  // 3: Sky Cyan / Azure
  { c1: '#23d5a2', c2: '#8dc1f1', c3: '#5e8fd9', c4: '#a9c9f5' },
  // 4: Sunset Amber
  { c1: '#ffac4d', c2: '#e8894a', c3: '#7480f1', c4: '#ffd36b' },
  // 5: Rose Coral
  { c1: '#ffac4d', c2: '#fa5f67', c3: '#686fdf', c4: '#ff9aa0' },
  // 6: Lilac Cyber
  { c1: '#bec2ff', c2: '#9aa3ff', c3: '#7480f1', c4: '#b3a6f5' },
  // 7: Aurora Teal
  { c1: '#8dc1f1', c2: '#23d5a2', c3: '#189370', c4: '#85ecce' },
] as const satisfies readonly OrbPaletteConfig[];

export function getOrbPaletteBySeed(seed: string): OrbPaletteConfig {
  if (!seed) return ORB_PALETTES[0];
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const index = (hash >>> 0) % ORB_PALETTES.length;
  return ORB_PALETTES[index] ?? ORB_PALETTES[0];
}

export interface AgentOrbProps {
  readonly size?: number | string | undefined;
  readonly state?: AIOrbState | undefined;
  readonly palette?: OrbPaletteConfig | undefined;
  readonly seed?: string | undefined;
  readonly still?: boolean | undefined;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
}

export const AgentOrb: React.FC<AgentOrbProps> = ({
  size = 48,
  state = 'idle',
  palette,
  seed = 'zavorth',
  still = false,
  className = '',
  title,
}) => {
  const pixelSize = typeof size === 'number' ? `${size}px` : size;
  const numSize = typeof size === 'number' ? size : parseInt(size, 10) || 48;

  const resolvedPalette = useMemo(() => {
    if (palette) return palette;
    return getOrbPaletteBySeed(seed);
  }, [palette, seed]);

  // Derived dynamics by state
  const stateConfig = useMemo(() => {
    switch (state) {
      case 'listening':
        return { speed: 1.4, glow: 0.8, scale: 1.04, saturation: 1.3 };
      case 'thinking':
        return { speed: 2.2, glow: 0.9, scale: 0.98, saturation: 1.5 };
      case 'working':
        return { speed: 1.8, glow: 0.85, scale: 1.02, saturation: 1.4 };
      case 'done':
        return { speed: 0.8, glow: 0.5, scale: 1.0, saturation: 1.1 };
      case 'error':
        return { speed: 0.5, glow: 0.9, scale: 0.95, saturation: 1.8 };
      case 'idle':
      default:
        return { speed: 1.0, glow: 0.6, scale: 1.0, saturation: 1.2 };
    }
  }, [state]);

  const loopDurationSeconds = still ? 0 : (16 / stateConfig.speed).toFixed(1);
  const glowBlur = Math.max(numSize * 0.35, 8);
  const rimWidth = Math.max(numSize * 0.06, 1.5);
  const blurAmount = Math.max(numSize * 0.12, 3);
  const contrastAmount = numSize < 40 ? 1.2 : 1.5;

  const c1 = state === 'error' ? '#ef4444' : resolvedPalette.c1;
  const c2 = state === 'error' ? '#b91c1c' : resolvedPalette.c2;
  const c3 = state === 'error' ? '#f87171' : resolvedPalette.c3;
  const c4 = state === 'error' ? '#fca5a5' : resolvedPalette.c4;
  const bg = resolvedPalette.bg || 'var(--color-zv-canvas, #0b0f19)';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{
        width: pixelSize,
        height: pixelSize,
      }}
      title={title}
      data-testid="agent-orb"
      data-state={state}
    >
      {/* Outer ambient glow bloom */}
      <div
        className="absolute rounded-full pointer-events-none transition-opacity duration-500"
        style={{
          inset: '-15%',
          background: `radial-gradient(circle at 50% 50%, ${c2} 0%, transparent 68%)`,
          filter: `blur(${glowBlur}px)`,
          opacity: stateConfig.glow,
        }}
      />

      {/* Main Orb Body with Rotating Conic Multi-Mesh */}
      <div
        className="agent-orb-core w-full h-full rounded-full relative overflow-hidden isolate"
        style={{
          filter: `saturate(${stateConfig.saturation})`,
          transform: `scale(${stateConfig.scale})`,
        }}
      >
        {/* Animated Mesh Layer */}
        <div
          className="agent-orb-mesh absolute inset-0 w-full h-full rounded-full"
          style={{
            animation: still ? 'none' : `agent-orb-spin ${loopDurationSeconds}s linear infinite`,
            background: `
              conic-gradient(from 0deg at 25% 70%, ${c3}, transparent 25% 75%, ${c3}),
              conic-gradient(from 90deg at 45% 75%, ${c2}, transparent 30% 70%, ${c2}),
              conic-gradient(from 180deg at 80% 20%, ${c1}, transparent 35% 65%, ${c1}),
              conic-gradient(from 270deg at 60% 35%, ${c4}, transparent 20% 80%, ${c4}),
              conic-gradient(from 45deg at 15% 15%, ${c2}, transparent 15% 85%, ${c2})
            `,
            boxShadow: `inset ${bg} 0 0 ${numSize * 0.15}px ${numSize * 0.05}px`,
            filter: `blur(${blurAmount}px) contrast(${contrastAmount}) saturate(1.4)`,
          }}
        />

        {/* Specular Drifting Sheen Layer */}
        <div
          className="agent-orb-sheen absolute inset-0 w-full h-full rounded-full pointer-events-none"
          style={{
            background: `
              radial-gradient(circle at 30% 25%, rgba(255, 255, 255, 0.45), transparent 40%),
              radial-gradient(circle at 70% 80%, rgba(255, 255, 255, 0.15), transparent 50%)
            `,
            mixBlendMode: 'screen',
            animation: still ? 'none' : 'agent-orb-drift 7s ease-in-out infinite alternate',
          }}
        />

        {/* Rim Lighting & Depth Shadow */}
        <div
          className="agent-orb-rim absolute inset-0 w-full h-full rounded-full pointer-events-none"
          style={{
            boxShadow: `
              inset 0 0 0 1px rgba(255, 255, 255, 0.22),
              inset 0 ${rimWidth}px ${rimWidth * 2}px rgba(255, 255, 255, 0.28),
              inset 0 -${rimWidth * 1.2}px ${rimWidth * 2.4}px rgba(0, 0, 0, 0.45)
            `,
          }}
        />
      </div>

      {/* Embedded Dynamic CSS Keyframes */}
      <style>{`
        @keyframes agent-orb-spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        @keyframes agent-orb-drift {
          0% {
            transform: translate(-4%, -4%) scale(1.03);
          }
          100% {
            transform: translate(5%, 5%) scale(1.1);
          }
        }
      `}</style>
    </div>
  );
};
