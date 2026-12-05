import React, { useState } from 'react';
import { IconArrowRight, IconCheck, IconChevronDown, IconAlertCircle } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import { ConversationAvatar } from './ConversationAvatar';

export interface BotExchangeTarget {
  readonly id: string;
  readonly name: string;
  readonly status?: 'queued' | 'working' | 'completed' | 'failed';
  readonly preview?: string;
}

export interface BotExchangePayload {
  readonly fromId: string;
  readonly fromName: string;
  readonly targets: readonly BotExchangeTarget[];
  readonly summary?: string;
  readonly detail?: string;
  readonly status?: 'queued' | 'working' | 'completed' | 'failed';
  readonly timestamp?: number;
}

export function extractBotExchange(
  metadata: Readonly<Record<string, unknown>> | undefined,
): BotExchangePayload | null {
  if (!metadata) return null;
  const raw = metadata.botExchange ?? metadata.handoff;
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const fromName = typeof record.fromName === 'string' ? record.fromName.trim() : '';
  const fromId = typeof record.fromId === 'string' ? record.fromId.trim() : fromName;
  const rawTargets = Array.isArray(record.targets)
    ? record.targets
    : typeof record.toName === 'string'
      ? [{ id: String(record.toId ?? record.toName), name: record.toName, status: record.status }]
      : [];
  const targets: BotExchangeTarget[] = [];
  for (const item of rawTargets) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const name = typeof t.name === 'string' ? t.name.trim() : '';
    if (!name) continue;
    const rawStatus = typeof t.status === 'string' ? t.status : undefined;
    const status =
      rawStatus === 'queued' || rawStatus === 'working' || rawStatus === 'completed' || rawStatus === 'failed'
        ? rawStatus
        : undefined;
    targets.push({
      id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : name,
      name,
      status,
      preview: typeof t.preview === 'string' ? t.preview : undefined,
    });
  }
  if (!fromName || targets.length === 0) return null;
  const rawStatus = typeof record.status === 'string' ? record.status : undefined;
  const status =
    rawStatus === 'queued' || rawStatus === 'working' || rawStatus === 'completed' || rawStatus === 'failed'
      ? rawStatus
      : undefined;
  return {
    fromId,
    fromName,
    targets,
    summary: typeof record.summary === 'string' ? record.summary : undefined,
    detail: typeof record.detail === 'string' ? record.detail : undefined,
    status,
    timestamp: typeof record.timestamp === 'number' ? record.timestamp : undefined,
  };
}

export interface BotExchangeMarkerProps {
  readonly exchange: BotExchangePayload;
  readonly bots: readonly BotSummary[];
  readonly onSelectBot?: (botId: string) => void;
}

export const BotExchangeMarker: React.FC<BotExchangeMarkerProps> = ({
  exchange,
  bots,
  onSelectBot,
}) => {
  const [expanded, setExpanded] = useState(false);
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');

  const findBot = (id: string, name: string): BotSummary | undefined =>
    bots.find((b) => b.id === id || b.name.toLowerCase() === name.toLowerCase());

  const senderBot = findBot(exchange.fromId, exchange.fromName);
  const primaryTarget = exchange.targets[0];
  const primaryTargetBot = primaryTarget ? findBot(primaryTarget.id, primaryTarget.name) : undefined;
  const tintColor = primaryTargetBot?.color ?? '#6366f1';

  const isRunning =
    exchange.status === 'working' ||
    exchange.status === 'queued' ||
    exchange.targets.some((t) => t.status === 'working' || t.status === 'queued');
  const isFailed =
    exchange.status === 'failed' || exchange.targets.some((t) => t.status === 'failed');

  const hasExpandable = Boolean(exchange.detail || exchange.summary || exchange.targets.some((t) => t.preview));
  const timeLabel =
    exchange.timestamp && Number.isFinite(exchange.timestamp)
      ? new Date(exchange.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : null;

  return (
    <div
      data-testid="bot-exchange-marker"
      className="zv-msg-enter mx-auto my-2 w-full max-w-[680px] px-3"
    >
      <div className="rounded-xl border border-zv-line/80 bg-zv-surface/55 px-3 py-2 transition-colors hover:border-zv-line-strong/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-zv-primary">
              <ConversationAvatar
                kind="agent"
                name={senderBot?.name ?? exchange.fromName}
                size={24}
                bot={senderBot}
                motion={isRunning ? 'stage' : 'idle'}
              />
              <span className="truncate">{senderBot?.name ?? exchange.fromName}</span>
            </span>

            <IconArrowRight size={12.5} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
            <span className="text-[11.5px] text-zv-muted">
              {isPt ? 'enviou para' : 'sent to'}
            </span>

            <div className="flex flex-wrap items-center gap-1">
              {exchange.targets.slice(0, 3).map((target) => {
                const targetBot = findBot(target.id, target.name);
                const chipColor = targetBot?.color ?? tintColor;
                return (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => onSelectBot?.(targetBot?.id ?? target.id)}
                    style={{
                      backgroundColor: `color-mix(in srgb, ${chipColor} 12%, transparent)`,
                      borderColor: `color-mix(in srgb, ${chipColor} 28%, transparent)`,
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-medium text-zv-primary transition-opacity hover:opacity-85"
                  >
                    <ConversationAvatar
                      kind="agent"
                      name={targetBot?.name ?? target.name}
                      size={24}
                      bot={targetBot}
                      motion={target.status === 'working' ? 'stage' : 'idle'}
                      className="h-4 w-4 [&>*]:scale-75"
                    />
                    <span className="truncate">{targetBot?.name ?? target.name}</span>
                  </button>
                );
              })}
              {exchange.targets.length > 3 ? (
                <span className="rounded-full border border-zv-line bg-zv-canvas px-1.5 py-0.5 text-[10.5px] font-medium text-zv-muted">
                  +{exchange.targets.length - 3}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isRunning ? (
              <span className="zv-activity-shine text-[11px] font-medium text-zv-secondary">
                {isPt ? 'Trabalhando…' : 'Working…'}
              </span>
            ) : isFailed ? (
              <IconAlertCircle size={13.5} stroke={1.8} className="text-zv-danger" aria-label="Failed" />
            ) : (
              <IconCheck size={13.5} stroke={1.8} className="text-emerald-600" aria-label="Completed" />
            )}

            {timeLabel ? (
              <time className="text-[10.5px] tabular-nums text-zv-muted">{timeLabel}</time>
            ) : null}

            {hasExpandable ? (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-label={isPt ? 'Alternar detalhes da troca entre agentes' : 'Toggle bot exchange details'}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <IconChevronDown
                  size={13}
                  stroke={1.8}
                  className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
                />
              </button>
            ) : null}
          </div>
        </div>

        {exchange.summary && !expanded ? (
          <p className="mt-1 truncate pl-7 text-[11.5px] text-zv-muted">{exchange.summary}</p>
        ) : null}

        {hasExpandable ? (
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
              expanded ? 'mt-2 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            }`}
          >
            <div className="overflow-hidden">
              <div className="space-y-1.5 border-t border-zv-line/70 pt-2 pl-7 text-xs leading-relaxed text-zv-secondary">
                {exchange.detail ? <p className="whitespace-pre-wrap">{exchange.detail}</p> : null}
                {exchange.targets
                  .filter((t) => t.preview)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="rounded-lg border border-zv-line/70 bg-zv-canvas/80 px-2.5 py-1.5"
                    >
                      <span className="font-medium text-zv-primary">{t.name}: </span>
                      <span>{t.preview}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
