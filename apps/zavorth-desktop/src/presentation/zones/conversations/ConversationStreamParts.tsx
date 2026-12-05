import React from 'react';
import {
  IconAdjustmentsHorizontal,
  IconArrowDown,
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

  const starterCards = [
    ...(onQuickPrompt
      ? [
          {
            id: 'align',
            icon: IconCompass,
            title: isPt ? 'Alinhar objetivo' : 'Align on goals',
            desc: isPt ? 'Resumir metas e próximos passos desta sala' : 'Summarize goals and next steps for this channel',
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
            title: isPt ? 'Planejar com @Zavorth' : 'Plan with @Zavorth',
            desc: isPt ? 'Estruturar tarefas e delegar para agentes' : 'Break down tasks and coordinate with agents',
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
            id: 'members',
            icon: IconUsers,
            title: isPt ? 'Membros e agentes' : 'Members & agents',
            desc: isPt ? 'Convidar pessoas, bots e ajustar auto-reply' : 'Invite people, bots, and configure auto-reply',
            action: onOpenSettings,
          },
          {
            id: 'customize',
            icon: IconAdjustmentsHorizontal,
            title: isPt ? 'Permissões e estilo' : 'Permissions & style',
            desc: isPt ? 'Definir regras de acesso, ícone e visualização' : 'Configure access rules, icon, and default view',
            action: onOpenSettings,
          },
        ]
      : []),
  ];

  return (
    <section
      data-testid="channel-welcome-hero"
      className="relative flex min-h-[56vh] flex-col items-center justify-center px-4 py-12 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -z-10 h-52 w-52 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-25"
        style={{
          background: accentColor
            ? `radial-gradient(circle, ${accentColor} 0%, transparent 70%)`
            : 'radial-gradient(circle, var(--zv-primary) 0%, transparent 72%)',
        }}
      />

      <div className="mb-4 transition-transform duration-300 hover:-translate-y-0.5">
        {channel.kind === 'dm' ? (
          <ConversationAvatar
            kind={channel.sessionId || dmBot ? 'agent' : 'person'}
            name={dmBot?.name ?? channel.name}
            size={56}
            bot={dmBot}
          />
        ) : (
          <span
            className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-zv-line/80 bg-zv-canvas text-zv-primary shadow-[0_8px_24px_rgba(0,0,0,0.06)]"
            style={
              accentColor
                ? {
                    borderColor: `${accentColor}38`,
                    backgroundColor: `${accentColor}12`,
                    color: accentColor,
                  }
                : undefined
            }
          >
            {channel.icon ? (
              renderCustomGlyph(channel.icon, 26, accentColor, 'hash')
            ) : isPrivate ? (
              <IconLock size={24} stroke={1.7} />
            ) : (
              <IconHash size={26} stroke={1.7} />
            )}
          </span>
        )}
      </div>

      <div className="flex items-center justify-center gap-2">
        <h2 className="text-[24px] font-bold tracking-tight text-zv-primary">
          {channel.kind === 'channel' ? channel.name : (dmBot?.name ?? channel.name)}
        </h2>
        {channel.kind === 'channel' ? (
          <span className="rounded-full bg-zv-surface px-2 py-0.5 text-[10.5px] font-medium text-zv-muted ring-1 ring-zv-line/70">
            {visibilityBadge}
          </span>
        ) : null}
      </div>

      <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-zv-secondary">
        {channel.topic
          ? channel.topic
          : channel.kind === 'channel'
            ? isPt
              ? `Este é o início da sala ${channel.name}. Envie uma mensagem ou comece por uma das ações abaixo.`
              : `This is the beginning of ${channel.name}. Send a message or pick a starter below.`
            : isPt
              ? `Comece uma conversa direta com ${dmBot?.name ?? channel.name}.`
              : `Start a direct conversation with ${dmBot?.name ?? channel.name}.`}
      </p>

      {starterCards.length > 0 ? (
        <div className="mt-7 grid w-full max-w-[540px] grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
          {starterCards.map((card) => {
            const CardIcon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.action}
                className="group flex items-start gap-3 rounded-2xl border border-zv-line/80 bg-zv-surface/45 px-3.5 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-zv-line-strong hover:bg-zv-canvas hover:shadow-[0_6px_20px_rgba(0,0,0,0.05)]"
              >
                <span
                  className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zv-canvas text-zv-secondary ring-1 ring-zv-line/70 transition-colors group-hover:text-zv-primary"
                  style={accentColor ? { color: accentColor } : undefined}
                >
                  <CardIcon size={14.5} stroke={1.75} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-zv-primary">
                    {card.title}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-zv-muted">
                    {card.desc}
                  </span>
                </span>
              </button>
            );
          })}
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
