import React, { useEffect, useState } from 'react';
import { ProceduralAvatar, type AvatarShapeId } from '@zavorth/ui';

export interface CrewMemberSpec {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly shape: AvatarShapeId;
  readonly size: number;
  readonly offsetY: number;
  readonly delayMs: number;
}

/**
 * Uses Zavorth's canonical ProceduralAvatar faces (exact same geometry & palette
 * used across Bots and Salas) with organic wave motion and hover interaction.
 */
export const ZAVORTH_CREW_LINEUP: readonly CrewMemberSpec[] = [
  { id: 'crew-1', name: 'Scout', color: 'var(--zv-alias-info-solid, currentColor)', shape: 'pebble', size: 44, offsetY: 8, delayMs: 0 },
  { id: 'crew-2', name: 'Spark', color: 'var(--zv-alias-danger-solid, currentColor)', shape: 'squircle', size: 42, offsetY: -2, delayMs: 110 },
  { id: 'crew-3', name: 'Nova', color: 'var(--zv-alias-accent-solid, currentColor)', shape: 'teardrop', size: 60, offsetY: 4, delayMs: 220 },
  { id: 'crew-4', name: 'Zavorth', color: 'var(--zv-alias-success-solid, currentColor)', shape: 'gumdrop', size: 84, offsetY: -4, delayMs: 60 },
  { id: 'crew-5', name: 'Pixel', color: 'var(--zv-alias-pink-solid, currentColor)', shape: 'hexagon', size: 62, offsetY: 4, delayMs: 180 },
  { id: 'crew-6', name: 'Lime', color: 'var(--zv-alias-lime-solid, currentColor)', shape: 'circle', size: 40, offsetY: -2, delayMs: 290 },
  { id: 'crew-7', name: 'Teal', color: 'var(--zv-alias-teal-solid, currentColor)', shape: 'triangle', size: 46, offsetY: 10, delayMs: 140 },
];

export const InteractiveCrewLineup: React.FC<{ readonly compact?: boolean }> = ({
  compact = false,
}) => {
  const scale = compact ? 0.78 : 1;
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <div
      data-testid="zavorth-crew-lineup"
      className="flex items-end justify-center gap-3 sm:gap-5 select-none"
    >
      <style>{`
        @keyframes zvCrewBreathe {
          0%, 100% { transform: translateY(0px) scale(1, 1); }
          50% { transform: translateY(-6px) scale(0.97, 1.03); }
        }
        @keyframes zvCrewHoverPop {
          0% { transform: translateY(0) scale(1, 1); }
          30% { transform: translateY(-12px) scale(0.92, 1.08); }
          70% { transform: translateY(2px) scale(1.06, 0.94); }
          100% { transform: translateY(-3px) scale(1.03, 1.03); }
        }
        @keyframes zvZigzagFlow {
          0% { stroke-dashoffset: 180; }
          100% { stroke-dashoffset: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .zv-crew-char, .zv-zigzag-glow { animation: none !important; }
        }
      `}</style>
      {ZAVORTH_CREW_LINEUP.map((member) => {
        const isHovered = hoveredId === member.id;
        const pxSize = Math.round(member.size * scale);
        return (
          <div
            key={member.id}
            data-testid={`crew-char-${member.id}`}
            onMouseEnter={() => setHoveredId(member.id)}
            onMouseLeave={() => setHoveredId((prev) => (prev === member.id ? null : prev))}
            className="zv-crew-char cursor-pointer"
            style={{
              marginBottom: `${Math.round(member.offsetY * scale)}px`,
              transformOrigin: '50% 100%',
              animation: isHovered
                ? 'zvCrewHoverPop 400ms cubic-bezier(0.22, 1, 0.36, 1) forwards'
                : `zvCrewBreathe 2.6s ease-in-out ${member.delayMs}ms infinite`,
            }}
          >
            <ProceduralAvatar
              name={member.name}
              color={member.color}
              shape={member.shape}
              size={pxSize}
              interactive
              motion="stage"
              mood={isHovered ? 'delegating' : 'idle'}
            />
          </div>
        );
      })}
    </div>
  );
};

export interface ZavorthLoadingScreenProps {
  readonly label?: string;
  readonly visible?: boolean;
}

const LOADING_LINES = [
  'Opening Zavorth...',
  'Waking up your agents...',
  'Connecting to your workspace...',
];

export const ZavorthLoadingScreen: React.FC<ZavorthLoadingScreenProps> = ({
  label,
  visible = true,
}) => {
  const lines = LOADING_LINES;
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    if (!visible || label) return;
    const timer = window.setInterval(() => {
      setLineIdx((prev) => (prev + 1) % lines.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [visible, label, lines.length]);

  if (!visible) return null;

  return (
    <div
      data-testid="zavorth-loading-screen"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 bg-zv-canvas px-6 text-zv-primary"
    >
      <InteractiveCrewLineup />

      <div className="flex flex-col items-center gap-3">
        <div
          aria-hidden="true"
          className="h-1 w-28 overflow-hidden rounded-full bg-zv-line/40"
        >
          <div className="h-full w-1/2 animate-pulse rounded-full bg-zv-success" />
        </div>

        <p className="m-0 text-[13.5px] font-medium text-zv-muted">
          {label ?? lines[lineIdx]}
        </p>
      </div>
    </div>
  );
};
