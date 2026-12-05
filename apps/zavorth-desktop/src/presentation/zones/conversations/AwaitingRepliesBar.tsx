import React, { useState } from 'react';
import { IconChevronDown, IconPlayerStop, IconSend2 } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import { ConversationAvatar } from './ConversationAvatar';

export interface AwaitingReplyItem {
  readonly id: string;
  readonly agentId: string;
  readonly agentName: string;
  readonly status: 'queued' | 'working' | 'replied' | 'failed' | 'stopped';
  readonly preview?: string;
  readonly modelLabel?: string | null;
}

export interface AwaitingRepliesBarProps {
  readonly items: readonly AwaitingReplyItem[];
  readonly bots: readonly BotSummary[];
  readonly onStopItem?: (itemId: string) => void;
  readonly onSteerItem?: (item: AwaitingReplyItem) => void;
  readonly onOpenAgent?: (agentId: string) => void;
}

export const AwaitingRepliesBar: React.FC<AwaitingRepliesBarProps> = ({
  items,
  bots,
  onStopItem,
  onSteerItem,
  onOpenAgent,
}) => {
  const [expanded, setExpanded] = useState(true);
  if (items.length === 0) return null;

  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const completedCount = items.filter(
    (item) => item.status === 'replied' || item.status === 'failed' || item.status === 'stopped',
  ).length;
  const activeItem = items.find((item) => item.status === 'working' || item.status === 'queued') ?? items[0];
  const progress = items.length > 0 ? completedCount / items.length : 0;
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div
      data-testid="awaiting-replies-bar"
      className="mx-auto w-full max-w-[780px] px-6 pb-1.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150"
    >
      <div className="overflow-hidden rounded-2xl border border-zv-line/85 bg-zv-surface/85 shadow-[0_2px_10px_rgba(0,0,0,0.03)] backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-zv-hover/50"
        >
          <div className="flex min-w-0 items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 16 16" className="shrink-0 -rotate-90" aria-hidden="true">
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="text-zv-line-strong"
              />
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="text-zv-primary transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>
            <span className="tabular-nums text-[11px] font-semibold text-zv-secondary">
              {completedCount}/{items.length}
            </span>
            <span
              className={`truncate text-xs font-medium ${
                activeItem && (activeItem.status === 'working' || activeItem.status === 'queued')
                  ? 'zv-activity-shine text-zv-primary'
                  : 'text-zv-primary'
              }`}
            >
              {activeItem && (activeItem.status === 'working' || activeItem.status === 'queued')
                ? isPt
                  ? `Trabalhando: ${activeItem.agentName}`
                  : `Working: ${activeItem.agentName}`
                : isPt
                  ? 'Respostas delegadas concluídas'
                  : 'Delegated replies complete'}
            </span>
          </div>
          <IconChevronDown
            size={14}
            stroke={1.7}
            className={`shrink-0 text-zv-muted transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <ul className="divide-y divide-zv-line/60 border-t border-zv-line/70">
              {items.map((item) => {
                const bot = bots.find(
                  (b) => b.id === item.agentId || b.name.toLowerCase() === item.agentName.toLowerCase(),
                );
                const isWorking = item.status === 'working' || item.status === 'queued';
                return (
                  <li
                    key={item.id}
                    className="group/row flex items-center justify-between gap-2.5 px-3.5 py-2 transition-colors hover:bg-zv-hover/40"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenAgent?.(bot?.id ?? item.agentId)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <ConversationAvatar
                        kind="agent"
                        name={bot?.name ?? item.agentName}
                        size={24}
                        bot={bot}
                        motion={isWorking ? 'stage' : 'idle'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-zv-primary">
                            {bot?.name ?? item.agentName}
                          </span>
                          {item.modelLabel ? (
                            <span className="rounded border border-zv-line/70 bg-zv-canvas px-1 py-[0.5px] font-mono text-[9.5px] text-zv-muted">
                              {item.modelLabel}
                            </span>
                          ) : null}
                        </div>
                        {item.preview ? (
                          <p className="truncate text-[11px] text-zv-muted">{item.preview}</p>
                        ) : null}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-[11px] ${
                          isWorking ? 'zv-activity-shine font-medium text-zv-secondary' : 'text-zv-muted'
                        }`}
                      >
                        {item.status === 'working'
                          ? isPt
                            ? 'executando'
                            : 'working'
                          : item.status === 'queued'
                            ? isPt
                              ? 'na fila'
                              : 'queued'
                            : item.status === 'replied'
                              ? isPt
                                ? 'respondeu'
                                : 'replied'
                              : item.status === 'failed'
                                ? isPt
                                  ? 'falhou'
                                  : 'failed'
                                : isPt
                                  ? 'parado'
                                  : 'stopped'}
                      </span>

                      {isWorking && onSteerItem ? (
                        <button
                          type="button"
                          onClick={() => onSteerItem(item)}
                          title={isPt ? 'Direcionar agente' : 'Steer agent'}
                          aria-label={isPt ? 'Direcionar agente' : 'Steer agent'}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted opacity-0 transition-all hover:bg-zv-hover hover:text-zv-primary group-hover/row:opacity-100 focus:opacity-100"
                        >
                          <IconSend2 size={12.5} stroke={1.7} />
                        </button>
                      ) : null}

                      {isWorking && onStopItem ? (
                        <button
                          type="button"
                          onClick={() => onStopItem(item.id)}
                          title={isPt ? 'Parar execução' : 'Stop run'}
                          aria-label={isPt ? 'Parar execução' : 'Stop run'}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted opacity-0 transition-all hover:bg-zv-danger-soft hover:text-zv-danger group-hover/row:opacity-100 focus:opacity-100"
                        >
                          <IconPlayerStop size={12.5} stroke={1.8} />
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
