import React, { useEffect, useState } from 'react';
import { useLocale } from '@zavorth/ui';

export interface CrewMemberSpec {
  readonly id: string;
  readonly name: string;
  readonly fill: string;
  readonly highlight: string;
  readonly shadow: string;
  readonly path: string;
  readonly size: number;
  readonly offsetY: number;
  readonly delayMs: number;
}

export const ZAVORTH_CREW_LINEUP: readonly CrewMemberSpec[] = [
  {
    id: 'crew-1',
    name: 'Scout',
    fill: '#3b82f6',
    highlight: '#60a5fa',
    shadow: '#1d4ed8',
    path: 'M50 10 C70 10, 88 26, 86 50 C84 74, 70 90, 50 90 C30 90, 14 74, 14 50 C14 26, 30 10, 50 10 Z',
    size: 46,
    offsetY: 8,
    delayMs: 0,
  },
  {
    id: 'crew-2',
    name: 'Spark',
    fill: '#ef4444',
    highlight: '#f87171',
    shadow: '#b91c1c',
    path: 'M24 14 H76 C84 14, 88 20, 88 28 V72 C88 82, 82 88, 72 88 H28 C18 88, 12 82, 12 72 V28 C12 20, 16 14, 24 14 Z',
    size: 44,
    offsetY: -2,
    delayMs: 110,
  },
  {
    id: 'crew-3',
    name: 'Nova',
    fill: '#8b5cf6',
    highlight: '#a78bfa',
    shadow: '#5b21b6',
    path: 'M50 12 C62 12, 86 58, 88 74 C90 86, 78 90, 50 90 C22 90, 10 86, 12 74 C14 58, 38 12, 50 12 Z',
    size: 66,
    offsetY: 4,
    delayMs: 220,
  },
  {
    id: 'crew-4',
    name: 'Zavorth',
    fill: '#22c55e',
    highlight: '#4ade80',
    shadow: '#15803d',
    path: 'M50 8 C64 8, 90 54, 92 74 C94 88, 80 92, 50 92 C20 92, 6 88, 8 74 C10 54, 36 8, 50 8 Z',
    size: 92,
    offsetY: -4,
    delayMs: 60,
  },
  {
    id: 'crew-5',
    name: 'Pixel',
    fill: '#ec4899',
    highlight: '#f472b6',
    shadow: '#be185d',
    path: 'M22 14 H78 C86 14, 90 20, 90 28 V74 C90 84, 84 88, 74 88 H26 C16 88, 10 84, 10 74 V28 C10 20, 14 14, 22 14 Z',
    size: 68,
    offsetY: 4,
    delayMs: 180,
  },
  {
    id: 'crew-6',
    name: 'Lime',
    fill: '#84cc16',
    highlight: '#a3e635',
    shadow: '#4d7c0f',
    path: 'M50 12 C74 12, 88 28, 88 50 C88 74, 74 88, 50 88 C26 88, 12 74, 12 50 C12 28, 26 12, 50 12 Z',
    size: 42,
    offsetY: -2,
    delayMs: 290,
  },
  {
    id: 'crew-7',
    name: 'Teal',
    fill: '#14b8a6',
    highlight: '#2dd4bf',
    shadow: '#0f766e',
    path: 'M50 14 C62 14, 84 58, 86 74 C88 86, 76 90, 50 90 C24 90, 12 86, 14 74 C16 58, 38 14, 50 14 Z',
    size: 48,
    offsetY: 10,
    delayMs: 140,
  },
];

export const InteractiveCrewLineup: React.FC<{ readonly compact?: boolean }> = ({
  compact = false,
}) => {
  const scale = compact ? 0.78 : 1;
  const [pointer, setPointer] = useState<{ readonly x: number; readonly y: number }>({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setPointer({
        x: Math.max(-1, Math.min(1, nx)) * 11,
        y: Math.max(-1, Math.min(1, ny)) * 8,
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return (
    <div
      data-testid="zavorth-crew-lineup"
      className="flex items-end justify-center gap-3 sm:gap-5 select-none"
    >
      <style>{`
        @keyframes zvCrewBreathe {
          0%, 100% { transform: translateY(0px) scale(1, 1); }
          50% { transform: translateY(-7px) scale(0.97, 1.03); }
        }
        @keyframes zvCrewHoverPop {
          0% { transform: translateY(0) scale(1, 1); }
          30% { transform: translateY(-14px) scale(0.92, 1.1); }
          70% { transform: translateY(2px) scale(1.08, 0.92); }
          100% { transform: translateY(-4px) scale(1.04, 1.04); }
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
              width: pxSize,
              height: pxSize,
              marginBottom: `${Math.round(member.offsetY * scale)}px`,
              transformOrigin: '50% 100%',
              animation: isHovered
                ? 'zvCrewHoverPop 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards'
                : `zvCrewBreathe 2.6s ease-in-out ${member.delayMs}ms infinite`,
            }}
          >
            <svg
              viewBox="0 0 100 100"
              width={pxSize}
              height={pxSize}
              className="overflow-visible drop-shadow-[0_10px_18px_rgba(0,0,0,0.22)]"
            >
              <defs>
                <radialGradient id={`crew-grad-${member.id}`} cx="35%" cy="28%" r="72%">
                  <stop offset="0%" stopColor={member.highlight} />
                  <stop offset="58%" stopColor={member.fill} />
                  <stop offset="100%" stopColor={member.shadow} />
                </radialGradient>
              </defs>
              <path d={member.path} fill={`url(#crew-grad-${member.id})`} />
              <g
                style={{
                  transform: `translate(${pointer.x.toFixed(1)}px, ${pointer.y.toFixed(1)}px)`,
                  transition: 'transform 110ms ease-out',
                }}
              >
                <rect x="34" y="42" width="7.5" height="16" rx="3.75" fill="#fffdf8" />
                <rect
                  x="48"
                  y={isHovered ? '49' : '42'}
                  width="7.5"
                  height={isHovered ? '3.5' : '16'}
                  rx="3.75"
                  fill="#fffdf8"
                />
              </g>
            </svg>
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

const LOADING_LINES_PT = [
  'Abrindo o Zavorth...',
  'Acordando os agentes...',
  'Conectando ao seu workspace...',
];

const LOADING_LINES_EN = [
  'Opening Zavorth...',
  'Waking up your agents...',
  'Connecting to your workspace...',
];

export const ZavorthLoadingScreen: React.FC<ZavorthLoadingScreenProps> = ({
  label,
  visible = true,
}) => {
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const lines = isPt ? LOADING_LINES_PT : LOADING_LINES_EN;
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
        <svg width="124" height="14" viewBox="0 0 124 14" fill="none" aria-hidden="true">
          <path
            d="M2 11 L10 3 L18 11 L26 3 L34 11 L42 3 L50 11 L58 3 L66 11 L74 3 L82 11 L90 3 L98 11 L106 3 L114 11 L122 3"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="zv-zigzag-glow"
            d="M2 11 L10 3 L18 11 L26 3 L34 11 L42 3 L50 11 L58 3 L66 11 L74 3 L82 11 L90 3 L98 11 L106 3 L114 11 L122 3"
            stroke="#22c55e"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="46 134"
            style={{ animation: 'zvZigzagFlow 1.35s linear infinite' }}
          />
        </svg>

        <p className="m-0 text-[13.5px] font-medium text-zv-muted">
          {label ?? lines[lineIdx]}
        </p>
      </div>
    </div>
  );
};
