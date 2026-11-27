import React, { useMemo, useRef, useState, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { IconPointer } from '@tabler/icons-react';
import type {
  GhostCursorAction,
  ZavorthGhostCursorState,
} from '@/core/workbench/GhostStreamerTypes';

export type { GhostCursorAction, ZavorthGhostCursorState };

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

export type ZavorthGhostCursorActionLabelKey = GhostCursorActionLabelKey;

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
  readonly actionLabels?: Partial<Record<GhostCursorActionLabelKey, string>>;
}

const DEFAULT_OPERATOR = 'ZAVORTH';
const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 32,
  mass: 0.8,
};

export function ZavorthGhostCursor({
  state,
  isDimmed,
  className = '',
  onRollback,
  actionLabels,
}: ZavorthGhostCursorProps) {
  const visible = state?.visible ?? false;
  const effectiveIsDimmed = Boolean(state?.isDimmed || isDimmed);
  const targetX = state?.targetX ?? state?.x ?? 0;
  const targetY = state?.targetY ?? state?.y ?? 0;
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
      } catch (err) {
        console.debug('[ZavorthGhostCursor] Unable to measure SVG vector path length:', err);
      }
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

  const laserProgress = state?.laserProgress ?? 0;
  const isDrawing = Boolean(
    state?.vectorPath &&
      state?.laserProgress !== undefined &&
      laserProgress > 0 &&
      laserProgress < 1,
  );

  const effectivePathLength = state?.pathLength ?? pathLength;
  const dashOffset = effectivePathLength * (1 - Math.min(1, Math.max(0, laserProgress)));

  return (
    <div className={`pointer-events-none absolute inset-0 z-30 overflow-hidden ${className}`}>
      {/* Vector Laser Drawing Canvas (UI / Doc Agent Mode) */}
      {state?.vectorPath && laserProgress < 1 && (
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
          data-testid="zv-vector-drawing-canvas"
        >
          <defs>
            <linearGradient id="zv-laser-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--color-zv-primary)" />
              <stop offset="60%" stopColor="var(--color-zv-accent)" />
              <stop offset="100%" stopColor="var(--color-zv-info)" />
            </linearGradient>
          </defs>
          <motion.path
            ref={pathRef}
            d={state.vectorPath}
            fill="none"
            stroke="url(#zv-laser-gradient)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={effectivePathLength}
            animate={{
              strokeDashoffset: dashOffset,
              opacity: laserProgress > 0 && laserProgress < 1 ? 1 : 0,
            }}
            transition={{ duration: 0.08 }}
            className="zv-laser-path drop-shadow-sm"
          />
        </svg>
      )}

      {/* Active Node Selection Ring */}
      {bounds && (
        <motion.div
          data-testid="zv-ghost-node-bounds"
          initial={{ opacity: 0, left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
          animate={{ opacity: 1, left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
          exit={{ opacity: 0 }}
          transition={SPRING_TRANSITION}
          className="absolute rounded-xl border border-zv-accent/55 bg-zv-accent-soft/20 shadow-zv-md pointer-events-none"
        />
      )}

      {/* Spring-Driven Cursor Container */}
      <motion.div
        animate={{ x: targetX, y: targetY }}
        transition={isDrawing ? { duration: 0 } : SPRING_TRANSITION}
        className={`absolute top-0 left-0 flex flex-col items-start gap-1 select-none transition-opacity duration-150 ${
          effectiveIsDimmed
            ? 'opacity-40 blur-[0.5px] scale-95 pointer-events-none'
            : 'opacity-100 scale-100'
        }`}
        data-testid="zv-ghost-cursor"
        data-action={action}
        data-agent-kind={state?.agentKind ?? 'ui'}
        aria-hidden="true"
      >
        {/* Minimalist Vector Pointer - Frame-Locked Tip aligned at (0, 0) */}
        <div className="relative flex items-center justify-center -translate-x-[2px] -translate-y-[2px]">
          <IconPointer
            size={18}
            stroke={2}
            className="fill-zv-raised text-zv-primary drop-shadow-md shrink-0"
          />
        </div>

        {/* Technical Glass Presence Pill */}
        <div className="agent-micro-badge flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-semibold tracking-wider text-zv-primary shadow-zv-lg select-none bg-zv-raised/95 border border-zv-line-strong backdrop-blur-md">
          <span>{displayOperator}</span>

          <AnimatePresence mode="wait">
            {actionText && (
              <motion.span
                key={actionText}
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.12 }}
                className="text-zv-secondary text-[10px] font-normal"
              >
                · {actionText}
              </motion.span>
            )}
          </AnimatePresence>

          {state?.isStreaming && (
            <span className="ml-0.5 size-1.5 rounded-full bg-zv-accent animate-pulse" />
          )}

          {diffHash && onRollback && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRollback();
              }}
              className="pointer-events-auto ml-1 rounded px-1.5 py-0.5 text-[9.5px] text-zv-secondary hover:text-zv-primary bg-zv-sunken hover:bg-zv-hover border border-zv-line transition-colors cursor-pointer"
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
