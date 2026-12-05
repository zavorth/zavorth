import React from 'react';
import {
  IconAdjustmentsHorizontal,
  IconArrowDown,
  IconArrowRight,
  IconChevronRight,
  IconCompass,
  IconCornerDownRight,
  IconHash,
  IconLock,
  IconSparkles,
  IconUsers,
} from '@tabler/icons-react';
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
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const isPrivate = channel.visibility === 'private';
  const accentColor = channel.color ?? null;
  const visibilityBadge =
    channel.visibility === 'private'
      ? isPt
        ? 'Privada'
        : 'Private'
      : channel.visibility === 'role_restricted'
        ? isPt
          ? 'Por papel'
          : 'Role-restricted'
        : isPt
          ? 'Pública'
          : 'Public';

  const actionRows = [
    ...(onQuickPrompt
      ? [
          {
            id: 'align',
            icon: IconCompass,
            title: isPt ? 'Alinhar objetivo da sala' : 'Align on channel goals',
            hint: isPt ? 'Resumir metas e próximos passos' : 'Summarize goals & next steps',
            action: () =>
              onQuickPrompt(
                isPt
                  ? 'Resuma o objetivo e os próximos passos prioritários desta sala.'
                  : 'Summarize the goal and priority next steps for this channel.',
              ),
          },
          {
            id: 'plan',
            icon: IconSparkles,
            title: isPt ? 'Planejar tarefas com @Zavorth' : 'Plan tasks with @Zavorth',
            hint: isPt ? 'Estruturar prioridades com agentes' : 'Structure priorities with agents',
            action: () =>
              onQuickPrompt(
                isPt
                  ? '@Zavorth ajude a planejar as tarefas e prioridades deste canal.'
                  : '@Zavorth help plan the tasks and priorities for this channel.',
              ),
          },
        ]
      : []),
    ...(channel.kind === 'channel' && onOpenSettings
      ? [
          {
            id: 'settings',
            icon: IconUsers,
            title: isPt ? 'Configurar membros e permissões' : 'Configure members & permissions',
            hint: isPt ? 'Convidar agentes, pessoas e regras de acesso' : 'Invite agents, people & access rules',
            action: onOpenSettings,
          },
        ]
      : []),
  ];

  return (
    <section
      data-testid="channel-welcome-hero"
      className="mx-auto flex min-h-[52vh] w-full max-w-[600px] flex-col justify-end px-2 pb-6 pt-12 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div className="mb-4 flex items-center gap-3.5">
        {channel.kind === 'dm' ? (
          <ConversationAvatar
            kind={channel.sessionId || dmBot ? 'agent' : 'person'}
            name={dmBot?.name ?? channel.name}
            size={48}
            bot={dmBot}
          />
        ) : (
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zv-surface text-zv-primary">
            {channel.icon ? (
              renderCustomGlyph(channel.icon, 22, accentColor, 'hash')
            ) : isPrivate ? (
              <IconLock size={21} stroke={1.7} style={accentColor ? { color: accentColor } : undefined} />
            ) : (
              <IconHash size={22} stroke={1.7} style={accentColor ? { color: accentColor } : undefined} />
            )}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[22px] font-semibold tracking-tight text-zv-primary">
              {channel.kind === 'channel' ? channel.name : (dmBot?.name ?? channel.name)}
            </h2>
            {channel.kind === 'channel' ? (
              <span className="text-[11px] font-medium text-zv-muted">· {visibilityBadge}</span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[13.5px] leading-relaxed text-zv-secondary">
            {channel.topic
              ? channel.topic
              : channel.kind === 'channel'
                ? isPt
                  ? `Este é o início de ${channel.name}.`
                  : `This is the beginning of ${channel.name}.`
                : isPt
                  ? `Conversa direta com ${dmBot?.name ?? channel.name}.`
                  : `Direct conversation with ${dmBot?.name ?? channel.name}.`}
          </p>
        </div>
      </div>

      {actionRows.length > 0 ? (
        <>
          <div className="my-3 h-px w-full bg-gradient-to-r from-zv-line via-zv-line/45 to-transparent" />
          <div className="space-y-0.5">
            {actionRows.map((row) => {
              const RowIcon = row.icon;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={row.action}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-zv-hover/70"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <RowIcon
                      size={16}
                      stroke={1.65}
                      className="shrink-0 text-zv-muted transition-colors group-hover:text-zv-primary"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="text-[13px] font-medium text-zv-primary">{row.title}</span>
                      <span className="ml-2 hidden text-[12px] text-zv-muted sm:inline">{row.hint}</span>
                    </span>
                  </span>
                  <IconArrowRight
                    size={14}
                    stroke={1.7}
                    className="shrink-0 -translate-x-1 text-zv-muted opacity-0 transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </>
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
