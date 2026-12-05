import React, { useState } from 'react';
import { IconAlertCircle, IconCheck, IconChevronDown, IconLoader2 } from '@tabler/icons-react';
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

/**
 * OpenBot-style borderless inline action marker and collapsible vertical exchange list.
 * Renders directly in the message stream without heavy card framing.
 */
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

  const hasExpandable = Boolean(
    exchange.detail || exchange.summary || exchange.targets.length > 0,
  );
  const timeLabel =
    exchange.timestamp && Number.isFinite(exchange.timestamp)
      ? new Date(exchange.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : null;

  const targetSummaryLabel =
    exchange.targets.length === 1
      ? (primaryTargetBot?.name ?? primaryTarget?.name ?? '')
      : isPt
        ? `${exchange.targets.length} agentes`
        : `${exchange.targets.length} agents`;

  return (
    <div
      data-testid="bot-exchange-marker"
      role="group"
      aria-label={`${senderBot?.name ?? exchange.fromName} ${isPt ? 'enviou para' : 'messaged'} ${targetSummaryLabel}`}
      className="zv-msg-enter my-1.5 px-3 py-1"
    >
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] leading-snug text-zv-muted">
        <span className="inline-flex items-center gap-1.5 font-medium text-zv-secondary">
          <ConversationAvatar
            kind="agent"
            name={senderBot?.name ?? exchange.fromName}
            size={20}
            bot={senderBot}
            motion={isRunning ? 'stage' : 'idle'}
          />
          <span>{senderBot?.name ?? exchange.fromName}</span>
        </span>

        <span className="text-[12px] text-zv-muted">
          {isPt ? 'enviou para' : 'messaged'}
        </span>

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => hasExpandable && setExpanded((v) => !v)}
          style={{
            backgroundColor: `color-mix(in srgb, ${tintColor} 10%, transparent)`,
          }}
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium text-zv-primary transition-opacity hover:opacity-85"
        >
          <span className="flex -space-x-1.5" aria-hidden="true">
            {exchange.targets.slice(0, 3).map((target) => {
              const targetBot = findBot(target.id, target.name);
              return (
                <ConversationAvatar
                  key={target.id}
                  kind="agent"
                  name={targetBot?.name ?? target.name}
                  size={18}
                  bot={targetBot}
                  motion={target.status === 'working' ? 'stage' : 'idle'}
                  className="ring-2 ring-zv-canvas"
                />
              );
            })}
          </span>
          <span>{targetSummaryLabel}</span>
          {hasExpandable ? (
            <IconChevronDown
              size={12}
              stroke={2}
              className={`text-zv-muted transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
            />
          ) : null}
        </button>

        {isRunning ? (
          <span className="zv-activity-shine inline-flex items-center gap-1 text-[11.5px] font-medium text-zv-secondary">
            <IconLoader2 size={11.5} className="animate-spin" aria-hidden="true" />
            {isPt ? 'em andamento' : 'working'}
          </span>
        ) : isFailed ? (
          <span className="inline-flex items-center gap-1 text-[11.5px] text-zv-danger">
            <IconAlertCircle size={12} stroke={1.8} />
            {isPt ? 'falhou' : 'failed'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-0.5 text-[11.5px] text-zv-muted/80">
            <IconCheck size={12} stroke={2} />
          </span>
        )}

        {timeLabel ? (
          <time className="text-[11px] tabular-nums text-zv-muted/70">{timeLabel}</time>
        ) : null}
      </div>

      {hasExpandable ? (
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            expanded ? 'mt-2 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <ol
              className="ml-2.5 space-y-2 border-l border-zv-line/90 pl-4 text-xs"
              aria-label={isPt ? 'Histórico da troca entre agentes' : 'Agent exchange entries'}
            >
              {exchange.summary ? (
                <li className="text-[12px] leading-relaxed text-zv-secondary">
                  {exchange.summary}
                </li>
              ) : null}
              {exchange.detail ? (
                <li className="whitespace-pre-wrap text-[11.5px] leading-relaxed text-zv-muted">
                  {exchange.detail}
                </li>
              ) : null}
              {exchange.targets.map((target) => {
                const targetBot = findBot(target.id, target.name);
                const working = target.status === 'working' || target.status === 'queued';
                return (
                  <li key={target.id} className="flex items-start justify-between gap-3 py-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectBot?.(targetBot?.id ?? target.id)}
                      className="group flex min-w-0 items-start gap-2 text-left"
                    >
                      <ConversationAvatar
                        kind="agent"
                        name={targetBot?.name ?? target.name}
                        size={18}
                        bot={targetBot}
                        motion={working ? 'stage' : 'idle'}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-zv-primary group-hover:underline">
                          {targetBot?.name ?? target.name}
                        </span>
                        {target.preview ? (
                          <span className="ml-1.5 text-zv-muted">{target.preview}</span>
                        ) : null}
                      </span>
                    </button>
                    <span
                      className={`shrink-0 text-[11px] ${
                        working
                          ? 'zv-activity-shine font-medium text-zv-secondary'
                          : target.status === 'failed'
                            ? 'text-zv-danger'
                            : 'text-zv-muted/75'
                      }`}
                    >
                      {target.status === 'working'
                        ? isPt
                          ? 'pensando…'
                          : 'thinking…'
                        : target.status === 'queued'
                          ? isPt
                            ? 'na fila'
                            : 'queued'
                          : target.status === 'failed'
                            ? isPt
                              ? 'falhou'
                              : 'failed'
                            : isPt
                              ? 'respondeu'
                              : 'replied'}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ) : null}
    </div>
  );
};
