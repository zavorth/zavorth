import React from 'react';
import { IconArrowDown, IconChevronRight, IconCornerDownRight, IconHash, IconLock } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import type { Channel } from '@zavorth/gateway-client-core';
import { ConversationAvatar } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';

export function formatDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function formatDayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const todayKey = formatDayKey(now.getTime());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = formatDayKey(yesterday.getTime());
  const targetKey = formatDayKey(timestamp);

  const locale = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en';
  const isPt = locale.toLowerCase().startsWith('pt');
  if (targetKey === todayKey) return isPt ? 'Hoje' : 'Today';
  if (targetKey === yesterdayKey) return isPt ? 'Ontem' : 'Yesterday';

  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    }).format(date);
  } catch {
    return targetKey;
  }
}

export const DayDivider: React.FC<{ readonly timestamp: number }> = ({ timestamp }) => (
  <div className="my-4 flex items-center gap-3 select-none" role="separator">
    <span className="h-px flex-1 bg-zv-line/80" />
    <span className="rounded-full border border-zv-line/70 bg-zv-surface px-2.5 py-0.5 text-[11px] font-medium text-zv-muted">
      {formatDayLabel(timestamp)}
    </span>
    <span className="h-px flex-1 bg-zv-line/80" />
  </div>
);

export const ChannelWelcomeHero: React.FC<{
  readonly channel: Channel;
  readonly dmBot?: BotSummary;
  readonly onQuickPrompt?: (text: string) => void;
  readonly onOpenSettings?: () => void;
}> = ({ channel, dmBot, onQuickPrompt, onOpenSettings }) => {
  const t = useConversationText();
  const isPrivate = channel.visibility === 'private';
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const visLabel = isPt
    ? channel.visibility === 'private'
      ? 'Privada'
      : channel.visibility === 'role_restricted'
        ? 'Por cargo'
        : 'Pública'
    : channel.visibility;
  const quickStarters = isPt
    ? [
        'Resuma o objetivo e os próximos passos desta conversa',
        '@Zavorth ajude a planejar as tarefas desta sala',
      ]
    : [
        'Summarize the goal and next steps for this conversation',
        '@Zavorth help plan the tasks for this channel',
      ];

  return (
    <section className="my-6 rounded-2xl border border-zv-line/80 bg-zv-surface/40 p-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
      <div className="flex items-center gap-3">
        {channel.kind === 'dm' ? (
          <ConversationAvatar
            kind={channel.sessionId || dmBot ? 'agent' : 'person'}
            name={dmBot?.name ?? channel.name}
            size={36}
            bot={dmBot}
          />
        ) : (
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zv-line bg-zv-canvas text-zv-secondary">
            {isPrivate ? <IconLock size={18} stroke={1.7} /> : <IconHash size={20} stroke={1.7} />}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-semibold tracking-tight text-zv-primary">
              {channel.kind === 'channel' ? `# ${channel.name}` : (dmBot?.name ?? channel.name)}
            </h2>
            <span className="text-[11px] font-medium text-zv-muted">
              · {visLabel}
            </span>
          </div>
          {channel.topic ? (
            <p className="mt-0.5 text-xs text-zv-secondary">{channel.topic}</p>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-zv-muted">{t('conversations.empty')}</p>
      {(onQuickPrompt || (channel.kind === 'channel' && onOpenSettings)) ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {onQuickPrompt
            ? quickStarters.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQuickPrompt(prompt)}
                  className="rounded-xl border border-zv-line bg-zv-canvas px-3 py-1.5 text-left text-xs text-zv-secondary transition-colors hover:border-zv-line-strong hover:bg-zv-hover hover:text-zv-primary"
                >
                  {prompt}
                </button>
              ))
            : null}
          {channel.kind === 'channel' && onOpenSettings ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-xl border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-secondary transition-colors hover:border-zv-line-strong hover:bg-zv-hover hover:text-zv-primary"
            >
              {isPt ? 'Gerenciar participantes' : 'Manage members'}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export const MessageThreadLine: React.FC<{
  readonly active?: boolean;
  readonly replyCount?: number;
  readonly onClick: () => void;
}> = ({ active = false, replyCount = 0, onClick }) => {
  const t = useConversationText();
  const locale = typeof navigator !== 'undefined' && navigator.language ? navigator.language.toLowerCase() : 'en';
  const isPt = locale.startsWith('pt');
  const label =
    replyCount > 0
      ? isPt
        ? `${replyCount} ${replyCount === 1 ? 'resposta' : 'respostas'}`
        : `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`
      : t('conversations.threadTitle');

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group/thread -ml-1.5 mt-1 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium transition-colors ${
        active
          ? 'bg-zv-hover text-zv-primary'
          : 'text-zv-secondary hover:bg-zv-hover/75 hover:text-zv-primary'
      }`}
    >
      <IconCornerDownRight
        size={13}
        stroke={1.7}
        className={`shrink-0 transition-colors ${active ? 'text-zv-accent' : 'text-zv-muted group-hover/thread:text-zv-accent'}`}
        aria-hidden="true"
      />
      <span>{label}</span>
      <IconChevronRight
        size={11.5}
        stroke={1.8}
        className="shrink-0 text-zv-muted opacity-0 transition-all group-hover/thread:translate-x-0.5 group-hover/thread:opacity-100"
        aria-hidden="true"
      />
    </button>
  );
};

export const ScrollToLatestButton: React.FC<{
  readonly shown: boolean;
  readonly onClick: () => void;
}> = ({ shown, onClick }) => {
  if (!shown) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Scroll to latest messages"
      className="absolute bottom-4 right-6 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-zv-line bg-zv-canvas text-zv-primary shadow-md transition-all hover:bg-zv-hover active:scale-95 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150"
    >
      <IconArrowDown size={15} stroke={1.9} />
    </button>
  );
};
