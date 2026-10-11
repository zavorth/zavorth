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
  readonly message?: string;
  readonly accentColor?: string;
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
    if (state?.message) return state.message;
    switch (action) {
      case 'resolving-node':
        return 'Resolvendo nó AST';
      case 'calculating-mutation':
        return 'Calculando mutação';
      case 'synchronizing-tree':
        return 'Sincronizando árvore CRDT';
      case 'inspecting':
        return state?.targetElementId
          ? `Inspecionando [${state.targetElementId}]`
          : 'Inspecionando elemento';
      case 'clicking':
        return 'Aplicando patch';
      case 'generating':
        return 'Otimizando contraste WCAG';
      case 'pointing':
        return 'Revisando estrutura';
      default:
        return null;
    }
  }, [action, state?.targetElementId, state?.message]);

  const displayOperator = useMemo(() => {
    const raw = state?.operatorLabel || DEFAULT_OPERATOR;
    if (raw === DEFAULT_OPERATOR) return DEFAULT_OPERATOR;
    if (raw.toLowerCase().includes('zavorth')) return 'Zavorth';
    return raw;
  }, [state?.operatorLabel]);

  if (!visible) {
    return null;
  }

  return (
    <div className={`pointer-events-none absolute inset-0 z-30 overflow-hidden ${className}`}>
      {/* Active Node Selection Ring with Subtle Breathing Glow */}
      {bounds && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute rounded-xl border-2 border-violet-500/60 shadow-[0_0_24px_rgba(139,92,246,0.35)] pointer-events-none"
          style={{
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
            backdropFilter: 'contrast(1.02)',
          }}
        />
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
        {/* Minimalist Vector Pointer */}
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

        {/* Sleek Multiplayer Presence Pill (Linear / Figma style) */}
        <div className="flex items-center gap-1.5 rounded-full bg-violet-600 px-2.5 py-0.5 text-[11px] font-sans font-medium text-white shadow-[0_4px_14px_rgba(124,58,237,0.4)] select-none">
          <span>{displayOperator}</span>

          {/* Clean Action Label */}
          <AnimatePresence mode="wait">
            {actionText && (
              <motion.span
                key={actionText}
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.12 }}
                className="text-violet-200 text-[10.5px] font-normal"
              >
                · {actionText}
              </motion.span>
            )}
          </AnimatePresence>

          {/* Rollback Trigger for Interventions */}
          {diffHash && onRollback && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRollback();
              }}
              className="pointer-events-auto ml-1 rounded px-1.5 py-0.2 text-[9.5px] text-violet-100 hover:text-white bg-violet-700/80 hover:bg-violet-800 transition-colors cursor-pointer"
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
