import React from 'react';
import { IconLocation } from '@tabler/icons-react';
import type { GhostStreamerState } from '@/core/workbench/GhostStreamerState';

export interface GhostCursorOverlayProps {
  readonly streamerState: GhostStreamerState | null;
}

export const GhostCursorOverlay: React.FC<GhostCursorOverlayProps> = ({ streamerState }) => {
  if (!streamerState || !streamerState.isActive || !streamerState.range) {
    return null;
  }

  return (
    <div
      data-testid="ghost-cursor-overlay"
      className="pointer-events-none absolute top-3 right-4 z-20 flex items-center gap-2 rounded-full border border-zv-line-info/40 bg-zv-raised/95 px-3 py-1 font-mono text-[11px] font-medium text-zv-info shadow-zv-md backdrop-blur-md"
    >
      <IconLocation size={12} className="text-zv-info shrink-0" />
      <span className="truncate max-w-44 text-zv-primary">{streamerState.agentLabel}</span>
      <span className="text-zv-muted">·</span>
      <span className="text-zv-secondary font-normal">{streamerState.actionText}</span>
      {streamerState.isStreaming && (
        <span className="ml-0.5 size-1.5 rounded-full bg-zv-info animate-pulse" />
      )}
    </div>
  );
};
