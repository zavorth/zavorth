import React from 'react';
import { useTranslator } from '@zavorth/ui';

export type WorkingIndicatorPhase = 'thinking' | 'tools' | 'writing';

export interface WorkingIndicatorProps {
  readonly active: boolean;
  readonly phase?: WorkingIndicatorPhase;
  readonly activeToolName?: string | null;
  readonly elapsedMs?: number | null;
}

export const WorkingIndicator: React.FC<WorkingIndicatorProps> = ({
  active,
  phase = 'thinking',
  activeToolName = null,
  elapsedMs = null,
}) => {
  const t = useTranslator();

  if (!active) return null;

  const label =
    phase === 'tools'
      ? t('chat.working.tools')
      : phase === 'writing'
        ? t('chat.working.writing')
        : t('chat.working.thinking');

  const showElapsed = typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs > 0;
  const elapsedSec = showElapsed ? (elapsedMs / 1000).toFixed(1) : null;

  return (
    <div
      data-testid="working-indicator"
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-2.5 self-start rounded-full border border-zv-line/70 bg-zv-surface/75 px-3 py-1.5 text-[11.5px] text-zv-secondary shadow-xs"
    >
      {/* Kinetic 3-bar Pulse Combo */}
      <span className="inline-flex items-end gap-[2.5px] h-3" aria-hidden="true">
        <span className="w-[2.5px] h-2 rounded-full bg-zv-accent-solid motion-safe:animate-pulse" />
        <span className="w-[2.5px] h-3 rounded-full bg-zv-accent-solid/80 motion-safe:animate-pulse [animation-delay:150ms]" />
        <span className="w-[2.5px] h-1.5 rounded-full bg-zv-accent-solid/60 motion-safe:animate-pulse [animation-delay:300ms]" />
      </span>

      <span className="font-medium text-zv-primary">{label}</span>

      {activeToolName && (
        <span className="rounded bg-zv-canvas border border-zv-line/70 px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
          {activeToolName}
        </span>
      )}

      {elapsedSec && (
        <span className="font-mono text-[10.5px] text-zv-muted zv-tabular">
          {`${elapsedSec}s`}
        </span>
      )}
    </div>
  );
};
