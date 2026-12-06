import React from 'react';
import { useStore } from '@nanostores/react';
import { motion } from 'framer-motion';
import { IconNavigation } from '@tabler/icons-react';
import type { GhostStreamerState } from '@/core/workbench/GhostStreamerState';
import { reducedMotionStore } from '@/core/surfaces/ReducedMotionDetector';

export interface GhostCursorOverlayProps {
  readonly streamerState: GhostStreamerState | null;
  readonly lineHeight?: number;
  readonly gutterWidth?: number;
  readonly topOffset?: number;
}

const DEFAULT_LINE_HEIGHT = 20;
const DEFAULT_GUTTER_WIDTH = 48;
const DEFAULT_TOP_OFFSET = 8;

const RANGE_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 30,
  mass: 0.7,
};

export function GhostCursorOverlay({
  gutterWidth = DEFAULT_GUTTER_WIDTH,
  lineHeight = DEFAULT_LINE_HEIGHT,
  streamerState,
  topOffset = DEFAULT_TOP_OFFSET,
}: GhostCursorOverlayProps) {
  const reducedMotion = useStore(reducedMotionStore);
  if (!streamerState || !streamerState.isActive || !streamerState.range) {
    return null;
  }

  const transition = reducedMotion ? { duration: 0 } : RANGE_SPRING;

  const { startLine, endLine } = streamerState.range;
  const topPx = (startLine - 1) * lineHeight + topOffset;
  const heightPx = Math.max(lineHeight, (endLine - startLine + 1) * lineHeight);
  const pillTopPx = Math.max(4, topPx - 24);

  return (
    <div
      data-testid="ghost-cursor-overlay"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      {/* Translucent active line-range highlight */}
      <motion.div
        data-testid="ghost-cursor-line-range"
        initial={{ opacity: 0, left: gutterWidth, top: topPx, height: heightPx }}
        animate={{ opacity: 1, left: gutterWidth, top: topPx, height: heightPx }}
        transition={transition}
        className="absolute right-0 border-l-2 border-zv-info bg-zv-info-soft/45"
      />

      {/* Floating Ghost Cursor Pill anchored to target line range */}
      <motion.div
        data-testid="ghost-cursor-pill"
        initial={{ opacity: 0, left: gutterWidth + 32, top: pillTopPx }}
        animate={{ opacity: 1, left: gutterWidth + 32, top: pillTopPx }}
        transition={transition}
        className="absolute flex items-center gap-1.5 rounded-full border border-zv-info/50 bg-zv-raised/95 px-3 py-0.5 font-mono text-[11px] font-semibold text-zv-info shadow-zv-lg backdrop-blur-md"
      >
        <IconNavigation size={12} className="fill-current text-zv-info -rotate-45 shrink-0" />
        <span className="truncate max-w-64">{streamerState.agentLabel}</span>
        <span className="text-zv-muted">·</span>
        <span className="text-zv-secondary font-normal">{streamerState.actionText}</span>

        {streamerState.isStreaming && (
          <span
            className={`ml-1 size-1.5 rounded-full bg-zv-info-solid ${reducedMotion ? '' : 'animate-pulse'}`}
          />
        )}
      </motion.div>
    </div>
  );
}
