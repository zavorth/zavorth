import React, { useEffect, useMemo, useState } from 'react';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';

export type WorkingSurpriseKind =
  | 'orbital-pulse'
  | 'sonar-ping'
  | 'equalizer-bars'
  | 'helix-dots'
  | 'radar-sweep'
  | 'prism-shimmer'
  | 'matrix-blink'
  | 'beacon-wave'
  | 'compass-tick'
  | 'spark-chase'
  | 'morph-square'
  | 'breathing-orb';

export const WORKING_SURPRISE_KINDS: readonly WorkingSurpriseKind[] = [
  'orbital-pulse',
  'sonar-ping',
  'equalizer-bars',
  'helix-dots',
  'radar-sweep',
  'prism-shimmer',
  'matrix-blink',
  'beacon-wave',
  'compass-tick',
  'spark-chase',
  'morph-square',
  'breathing-orb',
];

/** Deterministically maps a tool invocation seed to one of 12 visual micro-animations. */
export function selectWorkingSurprise(seed: string): WorkingSurpriseKind {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % WORKING_SURPRISE_KINDS.length;
  return WORKING_SURPRISE_KINDS[idx] ?? 'orbital-pulse';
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
      <style>{`
        @keyframes zvToolGlyphFloat {
          0%, 100% { transform: translateY(0) scale(1); opacity: 0.72; }
          50% { transform: translateY(-2px) scale(1.18); opacity: 1; }
        }
        @keyframes zvToolGlyphRotate {
          to { transform: rotate(360deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .zv-tool-surprise-glyph { animation: none !important; }
        }
      `}</style>

      {surprise === 'equalizer-bars' || surprise === 'beacon-wave' ? (
        <div className="flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
          {[0, 120, 240].map((delay) => (
            <span
              key={delay}
              className="zv-tool-surprise-glyph w-[2px] h-2.5 rounded-full bg-zv-warning-solid"
              style={{
                animation: `zvToolGlyphFloat 900ms ease-in-out ${delay}ms infinite`,
              }}
            />
          ))}
        </div>
      ) : surprise === 'radar-sweep' || surprise === 'compass-tick' || surprise === 'orbital-pulse' ? (
        <span
          aria-hidden="true"
          className="zv-tool-surprise-glyph inline-block w-2.5 h-2.5 rounded-full border border-zv-warning-solid border-t-transparent shrink-0"
          style={{ animation: 'zvToolGlyphRotate 950ms linear infinite' }}
        />
      ) : surprise === 'morph-square' || surprise === 'matrix-blink' || surprise === 'prism-shimmer' ? (
        <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
          <span
            className="zv-tool-surprise-glyph w-1.5 h-1.5 rounded-[2px] bg-zv-warning-solid"
            style={{ animation: 'zvToolGlyphFloat 800ms ease-in-out infinite' }}
          />
          <span
            className="zv-tool-surprise-glyph w-1.5 h-1.5 rounded-[2px] bg-zv-accent-solid"
            style={{ animation: 'zvToolGlyphFloat 800ms ease-in-out 180ms infinite' }}
          />
        </div>
      ) : (
        <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
          <span
            className="zv-tool-surprise-glyph w-1 h-1 rounded-full bg-zv-warning-solid"
            style={{ animation: 'zvToolGlyphFloat 1050ms ease-in-out infinite' }}
          />
          <span
            className="zv-tool-surprise-glyph w-1 h-1 rounded-full bg-zv-warning-solid"
            style={{ animation: 'zvToolGlyphFloat 1050ms ease-in-out 150ms infinite' }}
          />
          <span
            className="zv-tool-surprise-glyph w-1 h-1 rounded-full bg-zv-warning-solid"
            style={{ animation: 'zvToolGlyphFloat 1050ms ease-in-out 300ms infinite' }}
          />
        </div>
      )}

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
