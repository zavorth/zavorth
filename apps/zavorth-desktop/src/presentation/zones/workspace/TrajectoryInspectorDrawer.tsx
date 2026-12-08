import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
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

const MAX_PAYLOAD_PREVIEW_CHARS = 1200;

export function safeFormatToolPayload(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') {
    return value.length > MAX_PAYLOAD_PREVIEW_CHARS
      ? `${value.slice(0, MAX_PAYLOAD_PREVIEW_CHARS)}...`
      : value;
  }
  try {
    const serialized = JSON.stringify(value, null, 2);
    if (!serialized || serialized === '{}') return '';
    return serialized.length > MAX_PAYLOAD_PREVIEW_CHARS
      ? `${serialized.slice(0, MAX_PAYLOAD_PREVIEW_CHARS)}...`
      : serialized;
  } catch {
    return String(value);
  }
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
  const [expandedToolId, setExpandedToolId] = useState<string | null>(null);

  const toolCalls = propToolCalls ?? [];
  const maxToolDurationMs = useMemo(() => {
    let max = 0;
    for (const call of toolCalls) {
      if (typeof call.durationMs === 'number' && call.durationMs > max) {
        max = call.durationMs;
      }
    }
    return max;
  }, [toolCalls]);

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

  const usage = resolvedTelemetry?.usage ?? resolvedRecord?.usage ?? null;
  const savings = resolvedTelemetry?.savings ?? resolvedRecord?.savings ?? null;

  const hasData = usage !== null || toolCalls.length > 0 || resolvedRecord !== null;

  const inputTokens = usage?.inputTokens ?? 0;
  const cacheReadTokens = usage?.cacheReadTokens ?? 0;
  const totalContextInputs = inputTokens + cacheReadTokens;
  const cacheHitPercentage =
    totalContextInputs > 0 ? Math.round((cacheReadTokens / totalContextInputs) * 100) : 0;

  const totalElapsedMs =
    resolvedRecord?.durationMs ?? resolvedTelemetry?.elapsedMs ?? 0;

  const ttftMs =
    propTtftMs ?? (totalElapsedMs > 0 ? Math.min(totalElapsedMs, Math.round(totalElapsedMs * 0.35)) : 0);
  const decodeMs = propDecodeMs ?? (totalElapsedMs > ttftMs ? totalElapsedMs - ttftMs : 0);

  const tokensPerSec = resolvedTelemetry?.tokensPerSecond ?? 0;

  return (
    <aside
      className={`zv-popover-enter fixed bottom-0 right-0 z-40 flex flex-col w-full max-w-xl h-[440px] max-h-[80vh] bg-zv-canvas text-zv-primary border-t md:border-l border-zv-line shadow-zv-xl font-sans overflow-hidden transition-[transform,opacity] duration-200 ${className}`.trim()}
      role="region"
      aria-label={t('trajectory.title')}
      data-testid="trajectory-inspector-drawer"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zv-line bg-zv-raised shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="chrome.activity" size={16} className="text-zv-muted shrink-0" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zv-primary truncate">
            {t('trajectory.title')}
          </h2>
          {turnId && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line-subtle text-zv-muted truncate">
              {turnId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {totalElapsedMs > 0 && (
            <div className="text-xs font-mono text-zv-muted">
              <span>{t('trajectory.totalDuration')}: </span>
              <strong className="text-zv-primary">{totalElapsedMs}ms</strong>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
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
          className="flex-1 flex flex-col items-center justify-center p-6 text-center text-zv-muted"
          data-testid="trajectory-no-data"
        >
          <Icon name="chrome.clock" size={24} className="mb-2 opacity-40" />
          <p className="text-xs font-normal max-w-xs">{t('trajectory.noData')}</p>
        </div>
      ) : (
        <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto">
          {/* Lane 1: Input (Prompt Assembly & Cache Hit) */}
          <section
            className="p-3 rounded-xl bg-zv-raised border border-zv-line-subtle"
            data-testid="trajectory-lane-input"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('trajectory.laneInput')}
              </span>
              <div className="text-xs font-mono text-zv-muted">
                <span>{t('trajectory.cacheHitLabel')}: </span>
                <strong className="text-zv-primary">{cacheHitPercentage}%</strong>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div className="p-2 rounded bg-zv-canvas border border-zv-line-subtle">
                <span className="text-[10px] text-zv-muted block">{t('trajectory.inputTokensLabel')}</span>
                <span className="font-semibold text-zv-primary">{inputTokens}</span>
              </div>
              <div className="p-2 rounded bg-zv-canvas border border-zv-line-subtle">
                <span className="text-[10px] text-zv-muted block">{t('trajectory.cacheReadLabel')}</span>
                <span className="font-semibold text-zv-primary">{cacheReadTokens}</span>
              </div>
              <div className="p-2 rounded bg-zv-canvas border border-zv-line-subtle">
                <span className="text-[10px] text-zv-muted block">{t('trajectory.compactedLabel')}</span>
                <span className="font-semibold text-zv-primary">{savings?.savedTokens ?? 0}</span>
              </div>
            </div>
          </section>

          {/* Lane 2: Model (TTFT vs Decode & Throughput) */}
          <section
            className="p-3 rounded-xl bg-zv-raised border border-zv-line-subtle"
            data-testid="trajectory-lane-model"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('trajectory.laneModel')}
              </span>
              {tokensPerSec > 0 && (
                <span className="text-xs font-mono text-zv-muted">
                  {tokensPerSec} t/s
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1 p-2 rounded bg-zv-canvas border border-zv-line-subtle flex items-center justify-between">
                <span className="text-xs text-zv-muted font-medium">
                  {t('trajectory.ttftLabel')}
                </span>
                <span className="text-xs font-mono font-semibold text-zv-primary">{ttftMs}ms</span>
              </div>

              <div className="flex-1 p-2 rounded bg-zv-canvas border border-zv-line-subtle flex items-center justify-between">
                <span className="text-xs text-zv-muted font-medium">
                  {t('trajectory.decodeLabel')}
                </span>
                <span className="text-xs font-mono font-semibold text-zv-primary">{decodeMs}ms</span>
              </div>
            </div>
          </section>

          {/* Lane 3: Tools (Expandable Inspection + Relative Latency Bars) */}
          <section
            className="p-3 rounded-xl bg-zv-raised border border-zv-line-subtle"
            data-testid="trajectory-lane-tools"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('trajectory.laneTools')}
              </span>
              <span className="text-[10px] font-mono text-zv-muted">
                {toolCalls.length} calls
              </span>
            </div>

            {toolCalls.length === 0 ? (
              <div className="text-xs text-zv-muted py-1">
                {t('trajectory.noToolExecutions')}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {toolCalls.map((tool) => {
                  const isExpanded = expandedToolId === tool.id;
                  const argsText = safeFormatToolPayload(tool.args);
                  const outputText = safeFormatToolPayload(tool.error ?? tool.result);
                  const durationBarPct =
                    maxToolDurationMs > 0 && typeof tool.durationMs === 'number' && tool.durationMs > 0
                      ? Math.max(4, Math.min(100, Math.round((tool.durationMs / maxToolDurationMs) * 100)))
                      : 0;

                  const statusClass =
                    tool.status === 'success'
                      ? 'bg-zv-success-soft text-zv-success border-zv-success/30'
                      : tool.status === 'error'
                        ? 'bg-zv-danger-soft text-zv-danger border-zv-line-danger'
                        : tool.status === 'running'
                          ? 'bg-zv-accent-soft text-zv-accent border-zv-line-accent'
                          : 'bg-zv-sunken text-zv-muted border-zv-line-subtle';

                  return (
                    <div
                      key={tool.id}
                      data-testid={`trajectory-tool-${tool.id}`}
                      className="rounded-lg bg-zv-canvas border border-zv-line-subtle overflow-hidden"
                    >
                      <button
                        type="button"
                        data-testid={`trajectory-tool-toggle-${tool.id}`}
                        aria-expanded={isExpanded}
                        aria-label={`${t('trajectory.expandTool')}: ${tool.toolName}`}
                        onClick={() => setExpandedToolId(isExpanded ? null : tool.id)}
                        className="w-full flex flex-col gap-1.5 px-2.5 py-2 text-left hover:bg-zv-hover/50 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-mono">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isExpanded ? (
                              <IconChevronDown size={13} className="text-zv-muted shrink-0" />
                            ) : (
                              <IconChevronRight size={13} className="text-zv-muted shrink-0" />
                            )}
                            <span className="font-medium text-zv-primary truncate">
                              {tool.toolName}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border uppercase font-sans shrink-0 ${statusClass}`}
                            >
                              {tool.status}
                            </span>
                          </div>

                          <span className="text-zv-muted shrink-0 pl-2">
                            {tool.durationMs !== undefined ? `${tool.durationMs}ms` : '—'}
                          </span>
                        </div>

                        {durationBarPct > 0 && (
                          <div className="h-1 w-full rounded-full bg-zv-sunken overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                tool.status === 'error' ? 'bg-zv-danger-solid' : 'bg-zv-accent-solid'
                              }`}
                              style={{ width: `${durationBarPct}%` }}
                            />
                          </div>
                        )}
                      </button>

                      {isExpanded && (
                        <div
                          data-testid={`trajectory-tool-details-${tool.id}`}
                          className="border-t border-zv-line-subtle bg-zv-surface/40 px-3 py-2.5 space-y-2.5 text-[11px]"
                        >
                          {!argsText && !outputText ? (
                            <p className="m-0 text-zv-muted">{t('trajectory.toolNoPayload')}</p>
                          ) : (
                            <>
                              {argsText && (
                                <div className="space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zv-muted">
                                    {t('trajectory.toolArgs')}
                                  </div>
                                  <pre className="m-0 max-h-36 overflow-auto rounded-md border border-zv-line-subtle bg-zv-canvas p-2 font-mono text-[11px] text-zv-secondary whitespace-pre-wrap break-words">
                                    {argsText}
                                  </pre>
                                </div>
                              )}

                              {outputText && (
                                <div className="space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zv-muted">
                                    {t('trajectory.toolResult')}
                                  </div>
                                  <pre
                                    className={`m-0 max-h-40 overflow-auto rounded-md border p-2 font-mono text-[11px] whitespace-pre-wrap break-words ${
                                      tool.status === 'error'
                                        ? 'border-zv-line-danger bg-zv-danger-soft/40 text-zv-danger'
                                        : 'border-zv-line-subtle bg-zv-canvas text-zv-primary'
                                    }`}
                                  >
                                    {outputText}
                                  </pre>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
