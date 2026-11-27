import React from 'react';
import { IconPencil } from '@tabler/icons-react';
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
      className="pointer-events-none absolute bottom-4 right-4 z-20 flex flex-col gap-1.5 rounded-xl border border-zv-line bg-zv-raised/95 px-3 py-2 text-[11px] shadow-zv-lg backdrop-blur-md min-w-[210px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <IconPencil size={12} className="text-zv-primary shrink-0" />
          <span className="truncate font-medium text-zv-primary">{streamerState.agentLabel}</span>
        </div>
        {streamerState.isStreaming && (
          <span className="size-1.5 rounded-full bg-zv-primary animate-pulse shrink-0" />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-zv-muted">
        <span className="truncate">{streamerState.actionText}</span>
        <span className="tabular-nums shrink-0">{streamerState.progress}%</span>
      </div>
      <div className="h-0.5 w-full overflow-hidden rounded-full bg-zv-sunken">
        <div className="h-full w-2/3 rounded-full bg-zv-primary/70 animate-pulse" />
      </div>
    </div>
  );
};
