import React, { useEffect, useMemo, useState } from 'react';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';

export type WorkingSurpriseKind =
  | 'southpaw'
  | 'flurry'
  | 'spin'
  | 'shadowbox'
  | 'backflip'
  | 'zen'
  | 'drummer'
  | 'peekaboo'
  | 'nodoff'
  | 'curious'
  | 'omnom'
  | 'fakeout';

export const WORKING_SURPRISE_KINDS: readonly WorkingSurpriseKind[] = [
  'southpaw',
  'flurry',
  'spin',
  'shadowbox',
  'backflip',
  'zen',
  'drummer',
  'peekaboo',
  'nodoff',
  'curious',
  'omnom',
  'fakeout',
];

/** Deterministically maps a tool invocation seed to one of the 12 working animations. */
export function selectWorkingSurprise(seed: string): WorkingSurpriseKind {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % WORKING_SURPRISE_KINDS.length;
  return WORKING_SURPRISE_KINDS[idx] ?? 'spin';
}

export interface ToolLoadingIndicatorProps {
  readonly toolId?: string;
  readonly toolAction?: string;
  readonly startedAtMs?: number;
}

export const ToolLoadingIndicator: React.FC<ToolLoadingIndicatorProps> = ({
  toolId = '90681604-3617-47a7-af8c-4cca4ab27c02',
  toolAction = 'generate image, 90681604-3617-47a7...',
  startedAtMs,
}) => {
  const t = useLocaleTranslator();
  const surprise = useMemo(
    () => selectWorkingSurprise(`${toolId}:${toolAction}`),
    [toolId, toolAction],
  );
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const base = startedAtMs ?? Date.now();
    const sync = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - base) / 1000)));
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [startedAtMs, toolId, toolAction]);

  return (
    <div
      data-testid="tool-loading-indicator"
      data-surprise-kind={surprise}
      className="flex items-center gap-2 text-[11px] font-mono text-zv-muted select-none py-0.5"
    >
      <div
        aria-hidden="true"
        className={`zv-working-surprise zv-working-surprise--${surprise} flex items-center gap-0.5 shrink-0`}
      >
        <span className="zv-working-bar zv-working-bar--a w-1 h-1 rounded-full bg-zv-warning-solid" />
        <span className="zv-working-bar zv-working-bar--b w-1 h-1 rounded-full bg-zv-warning-solid" />
        <span className="zv-working-bar zv-working-bar--c w-1 h-1 rounded-full bg-zv-accent-solid" />
      </div>

      <div className="truncate text-zv-muted min-w-0 flex-1">
        <span>{t('workspace.loadingTools')} </span>
        <span className="text-zv-secondary">{toolId}</span>
        <span>: {toolAction}</span>
      </div>

      {elapsedSec > 0 && (
        <span
          data-testid="tool-loading-elapsed"
          className="shrink-0 rounded-full border border-zv-line-subtle bg-zv-surface px-1.5 py-0.5 text-[9.5px] tabular-nums text-zv-secondary"
        >
          {`${elapsedSec}s`}
        </span>
      )}
    </div>
  );
};
