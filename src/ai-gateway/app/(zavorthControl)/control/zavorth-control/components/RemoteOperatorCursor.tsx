import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface RemoteOperatorCursorState {
  readonly actorId: string;
  readonly displayName: string;
  readonly color: string;
  readonly role?: 'owner' | 'operator' | 'guest' | 'agent';
  readonly x: number;
  readonly y: number;
  readonly activeNodeId?: string | null;
  readonly bounds?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly status?: string;
  readonly isTyping?: boolean;
}

export interface RemoteOperatorCursorProps {
  readonly cursor: RemoteOperatorCursorState;
  readonly className?: string;
}

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 32,
  mass: 0.8,
};

/**
 * RemoteOperatorCursor
 *
 * High-density multi-operator collaborative presence indicator conforming to PLANO-N Frente 2:
 * - Pure technical dark mode styling with translucent borders and subtle glassmorphism.
 * - Zero emojis, zero saturated alerts.
 * - Minimalist vector SVG cursor tinted with canonical operator color.
 * - Physics-driven position interpolation via framer-motion.
 * - Active element outline with subtle glow matching operator identity.
 */
export function RemoteOperatorCursor({ cursor, className = '' }: RemoteOperatorCursorProps) {
  const { actorId, displayName, color, x, y, bounds, activeNodeId, isTyping, status } = cursor;

  return (
    <>
      {/* Remote Selection Bounding Box */}
      {bounds && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none absolute rounded"
          style={{
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
            border: `1.5px solid ${color}88`,
            boxShadow: `0 0 10px ${color}1a`,
            backdropFilter: 'contrast(1.02)',
          }}
          data-testid="zv-remote-selection-box"
          data-actor-id={actorId}
        >
          <span
            className="absolute -top-4 left-0 rounded px-1.5 py-0.2 text-[9px] font-mono tracking-wider border border-white/10"
            style={{
              backgroundColor: 'rgba(9, 9, 11, 0.92)',
              color: color,
            }}
          >
            {activeNodeId || displayName}
          </span>
        </motion.div>
      )}

      {/* Spring-Driven Remote Cursor */}
      <motion.div
        animate={{ x, y }}
        transition={SPRING_TRANSITION}
        className={`pointer-events-none absolute top-0 left-0 flex flex-col items-start gap-1 select-none z-40 ${className}`}
        data-testid="zv-remote-cursor"
        data-actor-id={actorId}
        aria-hidden="true"
      >
        {/* Precision Cursor Caret */}
        <div className="relative flex items-center justify-center">
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
          >
            <path
              d="M2 1L14 7L8.5 8.5L6.5 14L2 1Z"
              fill={color}
              stroke="#09090b"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* High-Density Operator Badge */}
        <div
          className="flex items-center gap-1.5 rounded bg-ui-bg-elevated px-2 py-0.5 text-[10px] font-mono tracking-wider border border-ui-base/10 shadow-xl backdrop-blur-md"
          style={{ borderLeftColor: color, borderLeftWidth: '2px' }}
        >
          <span className="font-medium text-ui-base">{displayName}</span>

          {/* Typing Indicator */}
          {isTyping && (
            <span className="flex items-center gap-0.5 text-[9px] text-ui-accent-secondary">
              <span className="inline-block w-1 h-1 rounded-full animate-ping" style={{ backgroundColor: color }} />
              <span>editando</span>
            </span>
          )}

          {/* Optional Action / Status */}
          <AnimatePresence mode="wait">
            {status && (
              <motion.span
                key={status}
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.12 }}
                className="text-zinc-400 border-l border-white/10 pl-1.5 text-[9px]"
              >
                {status}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </>
  );
}

export interface RemoteOperatorCursorsProps {
  readonly cursors?: readonly RemoteOperatorCursorState[];
  readonly className?: string;
}

export function RemoteOperatorCursors({ cursors = [], className = '' }: RemoteOperatorCursorsProps) {
  if (!cursors || cursors.length === 0) {
    return null;
  }

  return (
    <div className={`pointer-events-none absolute inset-0 z-40 overflow-hidden ${className}`}>
      {cursors.map((c) => (
        <RemoteOperatorCursor key={c.actorId} cursor={c} />
      ))}
    </div>
  );
}
