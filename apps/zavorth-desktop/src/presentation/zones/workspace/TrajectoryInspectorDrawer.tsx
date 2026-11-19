import React from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  $activeReasoningTelemetry,
  $sessionTokenomicsHistory,
  type ReasoningTelemetry,
  type TurnTokenomicsRecord,
} from '@/core/tokens/tokenomicsStore';
import type { ToolCallExecution } from '@/core/session/types';

export interface TrajectoryInspectorDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly turnId?: string;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly telemetry?: ReasoningTelemetry | null;
  readonly tokenomicsRecord?: TurnTokenomicsRecord | null;
  readonly ttftMs?: number;
  readonly decodeMs?: number;
  readonly className?: string;
}

export const TrajectoryInspectorDrawer: React.FC<TrajectoryInspectorDrawerProps> = ({
  isOpen,
  onClose,
  turnId,
  toolCalls: propToolCalls,
  telemetry: propTelemetry,
  tokenomicsRecord: propRecord,
  ttftMs: propTtftMs,
  decodeMs: propDecodeMs,
  className = '',
}) => {
  const t = useTranslator();
  const storeActiveTelemetry = useStore($activeReasoningTelemetry);
  const storeHistory = useStore($sessionTokenomicsHistory);

  if (!isOpen) {
    return null;
  }

  // Resolve telemetry: explicit prop > store matching turnId > active store telemetry
  const resolvedRecord =
    propRecord ??
    (turnId ? storeHistory.find((rec) => rec.turnId === turnId) ?? null : null);

  const resolvedTelemetry =
    propTelemetry ??
    (turnId && storeActiveTelemetry?.turnId === turnId
      ? storeActiveTelemetry
      : !turnId
      ? storeActiveTelemetry
      : null);

  const toolCalls = propToolCalls ?? [];

  const usage = resolvedTelemetry?.usage ?? resolvedRecord?.usage ?? null;
  const savings = resolvedTelemetry?.savings ?? resolvedRecord?.savings ?? null;

  const hasData = usage !== null || toolCalls.length > 0 || resolvedRecord !== null;

  // Calculate Cache Hit Rate
  const inputTokens = usage?.inputTokens ?? 0;
  const cacheReadTokens = usage?.cacheReadTokens ?? 0;
  const totalContextInputs = inputTokens + cacheReadTokens;
  const cacheHitPercentage =
    totalContextInputs > 0 ? Math.round((cacheReadTokens / totalContextInputs) * 100) : 0;

  // Compute TTFT & Decode Latencies
  const totalElapsedMs =
    resolvedRecord?.durationMs ?? resolvedTelemetry?.elapsedMs ?? 0;

  const ttftMs = propTtftMs ?? (totalElapsedMs > 0 ? Math.min(totalElapsedMs, Math.round(totalElapsedMs * 0.35)) : 0);
  const decodeMs = propDecodeMs ?? (totalElapsedMs > ttftMs ? totalElapsedMs - ttftMs : 0);

  const tokensPerSec = resolvedTelemetry?.tokensPerSecond ?? 0;

  return (
    <aside
      className={`fixed bottom-0 right-0 z-40 flex flex-col w-full max-w-xl h-96 bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] border-t md:border-l border-black/10 dark:border-white/[0.07] shadow-2xl font-sans overflow-hidden transition-all duration-200 ${className}`.trim()}
      role="region"
      aria-label={t('trajectory.title')}
      data-testid="trajectory-inspector-drawer"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-black/10 dark:border-white/[0.07] bg-[var(--zv-alias-surface-raised)]">
        <div className="flex items-center gap-2">
          <Icon name="chrome.activity" size={16} className="text-[var(--zv-alias-text-muted)]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            {t('trajectory.title')}
          </h2>
          {turnId && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5 text-[var(--zv-alias-text-muted)]">
              {turnId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {totalElapsedMs > 0 && (
            <div className="text-xs font-mono text-[var(--zv-alias-text-muted)]">
              <span>{t('trajectory.totalDuration')}: </span>
              <strong className="text-[var(--zv-alias-text-primary)]">{totalElapsedMs}ms</strong>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] transition-colors"
            title={t('action.close')}
            aria-label={t('action.close')}
            data-testid="trajectory-drawer-close"
          >
            <Icon name="chrome.x" size={14} />
          </button>
        </div>
      </div>

      {/* Body: 3 Temporal Lanes or No-Data */}
      {!hasData ? (
        <div
          className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[var(--zv-alias-text-muted)]"
          data-testid="trajectory-no-data"
        >
          <Icon name="chrome.clock" size={24} className="mb-2 opacity-40" />
          <p className="text-xs font-normal max-w-xs">{t('trajectory.noData')}</p>
        </div>
      ) : (
        <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto">
          {/* Lane 1: Input (Prompt Assembly & Cache Hit) */}
          <section
            className="p-3 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5"
            data-testid="trajectory-lane-input"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
                {t('trajectory.laneInput')}
              </span>
              <div className="text-xs font-mono text-[var(--zv-alias-text-muted)]">
                <span>{t('trajectory.cacheHitLabel')}: </span>
                <strong className="text-[var(--zv-alias-text-primary)]">{cacheHitPercentage}%</strong>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div className="p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5">
                <span className="text-[10px] text-[var(--zv-alias-text-muted)] block">Input tokens</span>
                <span className="font-semibold">{inputTokens}</span>
              </div>
              <div className="p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5">
                <span className="text-[10px] text-[var(--zv-alias-text-muted)] block">Cache read</span>
                <span className="font-semibold">{cacheReadTokens}</span>
              </div>
              <div className="p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5">
                <span className="text-[10px] text-[var(--zv-alias-text-muted)] block">Compacted</span>
                <span className="font-semibold">{savings?.savedTokens ?? 0}</span>
              </div>
            </div>
          </section>

          {/* Lane 2: Model (TTFT vs Decode & Throughput) */}
          <section
            className="p-3 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5"
            data-testid="trajectory-lane-model"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
                {t('trajectory.laneModel')}
              </span>
              {tokensPerSec > 0 && (
                <span className="text-xs font-mono text-[var(--zv-alias-text-muted)]">
                  {tokensPerSec} t/s
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {/* TTFT Pill */}
              <div className="flex-1 p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5 flex items-center justify-between">
                <span className="text-xs text-[var(--zv-alias-text-muted)] font-medium">
                  {t('trajectory.ttftLabel')}
                </span>
                <span className="text-xs font-mono font-semibold">{ttftMs}ms</span>
              </div>

              {/* Decode Pill */}
              <div className="flex-1 p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5 flex items-center justify-between">
                <span className="text-xs text-[var(--zv-alias-text-muted)] font-medium">
                  {t('trajectory.decodeLabel')}
                </span>
                <span className="text-xs font-mono font-semibold">{decodeMs}ms</span>
              </div>
            </div>
          </section>

          {/* Lane 3: Tools (Sequential / Parallel Tool Durations) */}
          <section
            className="p-3 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5"
            data-testid="trajectory-lane-tools"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
                {t('trajectory.laneTools')}
              </span>
              <span className="text-[10px] font-mono text-[var(--zv-alias-text-muted)]">
                {toolCalls.length} calls
              </span>
            </div>

            {toolCalls.length === 0 ? (
              <div className="text-xs text-[var(--zv-alias-text-muted)] py-1">
                No tool executions in this step
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {toolCalls.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-center justify-between p-2 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5 text-xs font-mono"
                    data-testid={`trajectory-tool-${tool.id}`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-medium text-[var(--zv-alias-text-primary)]">
                        {tool.toolName}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-sans ${
                          tool.status === 'success'
                            ? 'bg-black/5 dark:bg-white/10 text-[var(--zv-alias-text-primary)]'
                            : tool.status === 'error'
                            ? 'bg-black/10 dark:bg-white/20 text-[var(--zv-alias-text-muted)]'
                            : 'opacity-70'
                        }`}
                      >
                        {tool.status}
                      </span>
                    </div>

                    <span className="text-[var(--zv-alias-text-muted)] shrink-0 pl-2">
                      {tool.durationMs !== undefined ? `${tool.durationMs}ms` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
