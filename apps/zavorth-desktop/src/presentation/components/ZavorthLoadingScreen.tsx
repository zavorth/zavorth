import React, { useEffect, useState } from 'react';
import { ProceduralAvatar, useLocale } from '@zavorth/ui';

export interface CrewMemberSpec {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly shape: string;
  readonly size: number;
  readonly offsetY: number;
  readonly delayMs: number;
}

export const ZAVORTH_CREW_LINEUP: readonly CrewMemberSpec[] = [
  { id: 'crew-1', name: 'Scout', color: '#3b82f6', shape: 'pentagon', size: 42, offsetY: 10, delayMs: 0 },
  { id: 'crew-2', name: 'Spark', color: '#ef4444', shape: 'squircle', size: 40, offsetY: -4, delayMs: 120 },
  { id: 'crew-3', name: 'Nova', color: '#8b5cf6', shape: 'triangle', size: 58, offsetY: 4, delayMs: 240 },
  { id: 'crew-4', name: 'Zavorth', color: '#22c55e', shape: 'triangle', size: 84, offsetY: -6, delayMs: 80 },
  { id: 'crew-5', name: 'Pixel', color: '#ec4899', shape: 'squircle', size: 62, offsetY: 4, delayMs: 200 },
  { id: 'crew-6', name: 'Lime', color: '#84cc16', shape: 'circle', size: 38, offsetY: -2, delayMs: 300 },
  { id: 'crew-7', name: 'Teal', color: '#14b8a6', shape: 'triangle', size: 44, offsetY: 12, delayMs: 160 },
];

export const InteractiveCrewLineup: React.FC<{ readonly compact?: boolean }> = ({
  compact = false,
}) => {
  const scale = compact ? 0.78 : 1;
  return (
    <div
      data-testid="zavorth-crew-lineup"
      className="flex items-end justify-center gap-3 sm:gap-5 select-none"
    >
      <style>{`
        @keyframes zvCrewFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
        @keyframes zvZigzagShimmer {
          0% { stroke-dashoffset: 180; }
          100% { stroke-dashoffset: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .zv-crew-member, .zv-zigzag-path { animation: none !important; }
        }
      `}</style>
      {ZAVORTH_CREW_LINEUP.map((member) => (
        <div
          key={member.id}
          className="zv-crew-member transition-transform duration-200 hover:-translate-y-2 hover:scale-110"
          style={{
            marginBottom: `${Math.round(member.offsetY * scale)}px`,
            animation: `zvCrewFloat 3.1s ease-in-out ${member.delayMs}ms infinite`,
          }}
        >
          <ProceduralAvatar
            name={member.name}
            color={member.color}
            shape={member.shape}
            size={Math.round(member.size * scale)}
            interactive
            motion="stage"
            mood="idle"
          />
        </div>
      ))}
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
  const isPt = locale.toLowerCase().startsWith('pt');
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
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-7 bg-zv-canvas px-6 text-zv-primary"
    >
      <InteractiveCrewLineup />

      <div className="flex flex-col items-center gap-3">
        {/* Wavy zigzag shimmer progress line (matching VIDEO CARREGAMENTO OPENBOT.mp4) */}
        <svg
          width="116"
          height="14"
          viewBox="0 0 116 14"
          fill="none"
          aria-hidden="true"
          className="overflow-visible"
        >
          <path
            d="M2 11 L10 3 L18 11 L26 3 L34 11 L42 3 L50 11 L58 3 L66 11 L74 3 L82 11 L90 3 L98 11 L106 3 L114 11"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="zv-zigzag-path"
            d="M2 11 L10 3 L18 11 L26 3 L34 11 L42 3 L50 11 L58 3 L66 11 L74 3 L82 11 L90 3 L98 11 L106 3 L114 11"
            stroke="var(--zv-alias-success-solid, #22c55e)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="42 138"
            style={{ animation: 'zvZigzagShimmer 1.45s linear infinite' }}
          />
        </svg>

        <p className="m-0 text-[13.5px] font-medium text-zv-muted">
          {label ?? lines[lineIdx]}
        </p>
      </div>
    </div>
  );
};
