import React, { useMemo, useRef, useState, useLayoutEffect } from 'react';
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
  readonly agentKind?: 'ui' | 'doc';
  readonly isStreaming?: boolean;
  readonly streamingToken?: string;
  readonly vectorPath?: string;
  readonly laserProgress?: number;
  readonly pathLength?: number;
  readonly isDimmed?: boolean;
  /** Active line range in workspace/editor for pair-programming presence (SPEC-001 Pillar VII). */
  readonly activeLineRange?: { readonly startLine: number; readonly endLine: number; readonly file?: string } | null;
}

/**
 * Locale-override keys for every user-visible operational label in this
 * component. Stage keys mirror the GhostCursorAction values they label
 * (resolving-node, calculating-mutation, synchronizing-tree, inspecting)
 * plus the semantic stage labels for the remaining actions (applying-patch
 * for clicking, optimizing-contrast for generating, reviewing-structure
 * for pointing, inspecting-element for the target-less inspecting
 * variant) and the rollback trigger keys (button label + title/aria).
 * Internal defaults are English-first.
 */
export type GhostCursorActionLabelKey =
  | 'resolving-node'
  | 'calculating-mutation'
  | 'synchronizing-tree'
  | 'inspecting'
  | 'inspecting-element'
  | 'applying-patch'
  | 'optimizing-contrast'
  | 'reviewing-structure'
  | 'rollback'
  | 'rollback-title';

/** Backward-compatible alias for the label key union. */
export type ZavorthGhostCursorActionLabelKey = GhostCursorActionLabelKey;

/**
 * Internal EN-first default map. Every user-visible label string in this
 * component lives here — the render path routes through
 * resolveGhostCursorActionLabel, so no other literals are user-visible.
 */
const GHOST_CURSOR_ACTION_LABELS_EN: Readonly<Record<GhostCursorActionLabelKey, string>> = {
  'resolving-node': 'Resolving AST node',
  'calculating-mutation': 'Calculating mutation',
  'synchronizing-tree': 'Syncing CRDT tree',
  'inspecting': 'Inspecting',
  'inspecting-element': 'Inspecting element',
  'applying-patch': 'Applying patch',
  'optimizing-contrast': 'Optimizing WCAG contrast',
  'reviewing-structure': 'Reviewing structure',
  'rollback': 'Revert change',
  'rollback-title': 'Revert intervention',
};

/**
 * Pure label resolver: an override supplied by the host (Locales pipeline)
 * wins; otherwise the internal EN default is returned.
 */
export function resolveGhostCursorActionLabel(
  key: GhostCursorActionLabelKey,
  overrides?: Partial<Record<GhostCursorActionLabelKey, string>>,
): string {
  return overrides?.[key] ?? GHOST_CURSOR_ACTION_LABELS_EN[key];
}

export interface ZavorthGhostCursorProps {
  readonly state?: ZavorthGhostCursorState;
  readonly isDimmed?: boolean;
  readonly className?: string;
  readonly onRollback?: () => void;
  /**
   * Optional overrides for every user-visible operational label, sourced
   * from the host Locales pipeline (t()). Unmapped keys fall back to the
   * internal English defaults through resolveGhostCursorActionLabel.
   */
  readonly actionLabels?: Partial<Record<GhostCursorActionLabelKey, string>>;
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
 * - Non-intrusive one-click rollback trigger ("Revert change").
 */
export function ZavorthGhostCursor({ state, isDimmed, className = '', onRollback, actionLabels }: ZavorthGhostCursorProps) {
  const visible = state?.visible ?? false;
  const effectiveIsDimmed = Boolean(state?.isDimmed || isDimmed);
  const targetX = state?.targetX ?? state?.x ?? 0;
  const targetY = state?.targetY ?? state?.y ?? 0;
  const operatorLabel = state?.operatorLabel || DEFAULT_OPERATOR;
  const action = state?.action || 'idle';
  const bounds = state?.activeNodeBounds;
  const diffHash = state?.diffHash;

  const pathRef = useRef<SVGPathElement>(null);
  const [pathLength, setPathLength] = useState<number>(1000);

  useLayoutEffect(() => {
    if (pathRef.current) {
      try {
        const len = pathRef.current.getTotalLength();
        if (len > 0) {
          setPathLength(len);
        }
      } catch {}
    }
  }, [state?.vectorPath]);

  const actionText = useMemo((): string | null => {
    if (state?.message) return state.message;
    switch (action) {
      case 'resolving-node':
        return resolveGhostCursorActionLabel('resolving-node', actionLabels);
      case 'calculating-mutation':
        return resolveGhostCursorActionLabel('calculating-mutation', actionLabels);
      case 'synchronizing-tree':
        return resolveGhostCursorActionLabel('synchronizing-tree', actionLabels);
      case 'inspecting':
        return state?.targetElementId
          ? `${resolveGhostCursorActionLabel('inspecting', actionLabels)} [${state.targetElementId}]`
          : resolveGhostCursorActionLabel('inspecting-element', actionLabels);
      case 'clicking':
        return resolveGhostCursorActionLabel('applying-patch', actionLabels);
      case 'generating':
        return resolveGhostCursorActionLabel('optimizing-contrast', actionLabels);
      case 'pointing':
        return resolveGhostCursorActionLabel('reviewing-structure', actionLabels);
      default:
        return null;
    }
  }, [action, state?.targetElementId, state?.message, actionLabels]);

  const displayOperator = useMemo(() => {
    const raw = state?.operatorLabel || DEFAULT_OPERATOR;
    if (raw === DEFAULT_OPERATOR) return DEFAULT_OPERATOR;
    if (raw.toLowerCase().includes('zavorth')) return 'Zavorth';
    return raw;
  }, [state?.operatorLabel]);

  if (!visible) {
    return null;
  }

  const isDrawing = Boolean(
    state?.vectorPath &&
      state?.laserProgress !== undefined &&
      state.laserProgress > 0 &&
      state.laserProgress < 1,
  );

  const effectivePathLength = state?.pathLength ?? pathLength;

  return (
    <div className={`pointer-events-none absolute inset-0 z-30 overflow-hidden ${className}`}>
      {/* Vector Laser Drawing Canvas (Agent UI Mode) */}
      {state?.vectorPath && (state.laserProgress ?? 0) < 1 && (
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
          data-testid="zv-vector-drawing-canvas"
        >
          <defs>
            <linearGradient id="zv-laser-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="60%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <path
            ref={pathRef}
            d={state.vectorPath}
            fill="none"
            stroke="url(#zv-laser-gradient)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="zv-laser-path"
            style={{
              strokeDasharray: `${effectivePathLength}`,
              strokeDashoffset: `${effectivePathLength * (1 - Math.min(1, Math.max(0, state.laserProgress ?? 0)))}`,
              opacity: state.laserProgress !== undefined && state.laserProgress > 0 && state.laserProgress < 1 ? 1 : 0,
              filter: 'drop-shadow(0 0 3px rgba(255, 255, 255, 0.45))',
              willChange: 'stroke-dashoffset',
            }}
          />
        </svg>
      )}

      {/* Active Node Selection Ring with Neutral Technical Glow */}
      {bounds && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute rounded-xl border border-white/20 shadow-[0_0_20px_rgba(255,255,255,0.06)] bg-white/[0.02] pointer-events-none"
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
        transition={isDrawing ? { duration: 0 } : SPRING_TRANSITION}
        className={`absolute top-0 left-0 flex flex-col items-start gap-1 select-none transition-opacity duration-150 ${
          effectiveIsDimmed
            ? 'opacity-40 filter blur-[0.5px] scale-95 pointer-events-none'
            : 'opacity-100 scale-100'
        }`}
        data-testid="zv-ghost-cursor"
        data-action={action}
        aria-hidden="true"
      >
        {/* Minimalist Vector Pointer - Frame-Locked Tip aligned at (0, 0) */}
        <div className="relative flex items-center justify-center -translate-x-[2px] -translate-y-[2px]">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="currentColor"
            xmlns="http://www.w3.org/2000/svg"
            className="text-(--ui-text-primary) drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] flex-shrink-0"
          >
            <path d="M3 3l7 18 3-7 7-3L3 3z" />
          </svg>
        </div>

        {/* Minimalist Dark Glass Presence Pill */}
        <div className="agent-micro-badge flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-semibold tracking-wider text-white shadow-xl select-none bg-(--ui-bg-chrome)/95 border border-white/20 backdrop-blur-md">
          <span>{displayOperator}</span>

          {/* Clean Action Label or Pair-Programming Presence (SPEC-001 Pillar VII) */}
          <AnimatePresence mode="wait">
            {state?.activeLineRange ? (
              <motion.span
                key={`line-${state.activeLineRange.startLine}-${state.activeLineRange.endLine}`}
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.12 }}
                className="text-(--ui-yellow) text-[10px] font-semibold"
              >
                · {state.action === 'calculating-mutation' ? 'Editing' : 'Reading'} L{state.activeLineRange.startLine}-L{state.activeLineRange.endLine}
              </motion.span>
            ) : actionText ? (
              <motion.span
                key={actionText}
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.12 }}
                className="text-(--ui-text-secondary) text-[10px] font-normal"
              >
                · {actionText}
              </motion.span>
            ) : null}
          </AnimatePresence>

          {/* Rollback Trigger for Interventions */}
          {diffHash && onRollback && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRollback();
              }}
              className="pointer-events-auto ml-1 rounded px-1.5 py-0.2 text-[9.5px] text-(--ui-text-secondary) hover:text-(--ui-text-primary) bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer"
              title={`${resolveGhostCursorActionLabel('rollback-title', actionLabels)} ${diffHash}`}
              aria-label={`${resolveGhostCursorActionLabel('rollback-title', actionLabels)} ${diffHash}`}
            >
              {resolveGhostCursorActionLabel('rollback', actionLabels)} ({diffHash})
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
