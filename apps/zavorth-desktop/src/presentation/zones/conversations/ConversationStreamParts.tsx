import React from 'react';
import { IconArrowDown, IconChevronRight, IconCornerDownRight, IconHash, IconLock, IconSparkles, IconUsers } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import type { Channel } from '@zavorth/gateway-client-core';
import { renderCustomGlyph } from './CategorySettingsDialog';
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
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const isPrivate = channel.visibility === 'private';
  const accentColor = channel.color ?? null;
  const quickStarters = isPt
    ? [
        'Resumir o objetivo e próximos passos desta sala',
        '@Zavorth ajude a planejar as tarefas deste canal',
      ]
    : [
        'Summarize the goal and next steps for this channel',
        '@Zavorth help plan the tasks for this channel',
      ];

  return (
    <section className="px-2 pb-6 pt-10 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
      <div className="mb-3.5">
        {channel.kind === 'dm' ? (
          <ConversationAvatar
            kind={channel.sessionId || dmBot ? 'agent' : 'person'}
            name={dmBot?.name ?? channel.name}
            size={48}
            bot={dmBot}
          />
        ) : (
          <span
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-zv-surface text-zv-primary"
            style={
              accentColor
                ? { backgroundColor: `${accentColor}16`, color: accentColor }
                : undefined
            }
          >
            {channel.icon ? (
              renderCustomGlyph(channel.icon, 24, accentColor, 'hash')
            ) : isPrivate ? (
              <IconLock size={22} stroke={1.75} />
            ) : (
              <IconHash size={24} stroke={1.75} />
            )}
          </span>
        )}
      </div>

      <h2 className="text-[22px] font-bold tracking-tight text-zv-primary">
        {channel.kind === 'channel' ? channel.name : (dmBot?.name ?? channel.name)}
      </h2>

      <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-zv-secondary">
        {channel.topic
          ? channel.topic
          : channel.kind === 'channel'
            ? isPt
              ? `Este é o início da sala ${channel.name}. ${t('conversations.empty')}`
              : `This is the start of ${channel.name}. ${t('conversations.empty')}`
            : t('conversations.empty')}
      </p>

      {(onQuickPrompt || (channel.kind === 'channel' && onOpenSettings)) ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {onQuickPrompt
            ? quickStarters.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQuickPrompt(prompt)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/80 bg-zv-surface/60 px-3 py-1.5 text-left text-xs text-zv-secondary transition-colors hover:border-zv-line-strong hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconSparkles size={12.5} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
                  <span>{prompt}</span>
                </button>
              ))
            : null}
          {channel.kind === 'channel' && onOpenSettings ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
            >
              <IconUsers size={13} stroke={1.7} aria-hidden="true" />
              <span>{isPt ? 'Gerenciar membros' : 'Manage members'}</span>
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
