import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export type GhostCursorAction =
  | 'idle'
  | 'pointing'
  | 'clicking'
  | 'inspecting'
  | 'resolving-node'
  | 'calculating-mutation'
  | 'synchronizing-tree'
  | 'generating';

export interface ZavorthGhostCursorState {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly operatorLabel?: string;
  readonly operatorRole?: string;
  readonly action?: GhostCursorAction;
  readonly targetElementId?: string;
  readonly activeNodeBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  readonly diffHash?: string | null;
  readonly previousAttemptId?: string | null;
}

export interface ZavorthGhostCursorProps {
  readonly state?: ZavorthGhostCursorState;
  readonly className?: string;
  readonly onRollback?: () => void;
}

const DEFAULT_OPERATOR = 'ZAVORTH';
const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 32,
  mass: 0.8,
};

/**
 * ZavorthGhostCursor
 *
 * Technical Presence Indicator conforming to PLANO-N Phase 3 & 4 aesthetic guidelines:
 * - Pure technical dark mode (zinc-950/zinc-900), ultra-thin translucent borders (border-white/10),
 *   and discrete glassmorphism (backdrop-blur-md).
 * - Zero saturated alerts and zero emojis.
 * - Minimalist geometric vector icon (micro-rhombus ⟡ SVG) and sober typography (text-[11px], tracking-wider).
 * - Smooth spring physics via framer-motion (stiffness: 350, damping: 32).
 * - Sub-pixel vertical slide-fade text morphing for operational stages via AnimatePresence.
 * - Active node selection frame with subtle breathing glow and attenuated opacity.
 * - Non-intrusive one-click rollback trigger ("Reverter alteração").
 */
export function ZavorthGhostCursor({ state, className = '', onRollback }: ZavorthGhostCursorProps) {
  const visible = state?.visible ?? false;
  const targetX = state?.targetX ?? state?.x ?? 0;
  const targetY = state?.targetY ?? state?.y ?? 0;
  const operatorLabel = state?.operatorLabel || DEFAULT_OPERATOR;
  const action = state?.action || 'idle';
  const bounds = state?.activeNodeBounds;
  const diffHash = state?.diffHash;

  const actionText = useMemo((): string | null => {
    switch (action) {
      case 'resolving-node':
        return 'Resolvendo nó AST';
      case 'calculating-mutation':
        return 'Calculando mutação';
      case 'synchronizing-tree':
        return 'Sincronizando árvore';
      case 'inspecting':
        return state?.targetElementId ? `Inspecionando [${state.targetElementId}]` : 'Inspecionando elemento';
      case 'clicking':
        return 'Aplicando patch';
      case 'generating':
        return 'Sintetizando layout';
      case 'pointing':
        return 'Revisando estrutura';
      default:
        return null;
    }
  }, [action, state?.targetElementId]);

  if (!visible) {
    return null;
  }

  return (
    <div className={`pointer-events-none absolute inset-0 z-50 overflow-hidden ${className}`}>
      {/* Active Node Selection Ring with Subtle Breathing Glow */}
      {bounds && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute rounded border border-white/20 shadow-[0_0_12px_rgba(255,255,255,0.06)]"
          style={{
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
            backdropFilter: 'contrast(1.02)',
          }}
        >
          <span className="absolute -top-4 left-0 rounded bg-zinc-950/90 px-1.5 py-0.2 text-[9px] font-mono tracking-wider text-zinc-400 border border-white/10">
            {state?.targetElementId || 'AST'}
          </span>
        </motion.div>
      )}

      {/* Spring-Driven Cursor Container */}
      <motion.div
        animate={{ x: targetX, y: targetY }}
        transition={SPRING_TRANSITION}
        className="absolute top-0 left-0 flex flex-col items-start gap-1 select-none"
        data-testid="zv-ghost-cursor"
        data-action={action}
        aria-hidden="true"
      >
        {/* Minimalist Vector Pointer (Monochromatic Rhombus + Caret) */}
        <div className="relative flex items-center justify-center">
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
          >
            <path
              d="M3 2L15 8L9.5 10L7.5 15.5L3 2Z"
              fill="rgba(244, 244, 245, 0.95)"
              stroke="#09090b"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Technical Presence Badge */}
        <div className="flex items-center gap-1.5 rounded bg-zinc-950/90 px-2 py-0.5 text-[11px] font-mono tracking-wider text-zinc-300 border border-white/10 shadow-2xl backdrop-blur-md">
          {/* Micro-Rhombus Vector ⟡ */}
          <svg
            width="8"
            height="8"
            viewBox="0 0 8 8"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0 text-zinc-400"
          >
            <polygon points="4,0 8,4 4,8 0,4" fill="currentColor" opacity="0.8" />
          </svg>

          <span className="font-semibold text-zinc-200">{operatorLabel}</span>

          {/* Reactive Status Ticker with Sub-Pixel Slide-Fade Morphing */}
          <AnimatePresence mode="wait">
            {actionText && (
              <motion.span
                key={actionText}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.15 }}
                className="text-zinc-400 border-l border-white/10 pl-1.5 text-[10px]"
              >
                {actionText}
              </motion.span>
            )}
          </AnimatePresence>

          {/* Rollback Trigger for AI Interventions */}
          {diffHash && onRollback && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRollback();
              }}
              className="pointer-events-auto ml-1 rounded px-1 text-[9px] text-zinc-400 hover:text-zinc-200 hover:bg-white/10 transition-colors border border-white/10"
              title={`Reverter intervenção ${diffHash}`}
            >
              Reverter ({diffHash})
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
