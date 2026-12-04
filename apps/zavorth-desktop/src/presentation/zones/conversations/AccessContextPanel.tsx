import React from 'react';
import { useStore } from '@nanostores/react';
import type { Channel, ConversationMember, PresenceStatus } from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import { botsStore } from '@/core/session/SessionBus';
import { ConversationAvatar } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';
import { PresenceBadge } from './PresenceBadge';

export interface AccessContextPanelProps {
  readonly channel: Channel | null;
  readonly members: readonly ConversationMember[];
  readonly presenceBySubject: ReadonlyMap<string, PresenceStatus>;
  readonly approvals?: readonly ConversationApprovalItem[];
}

export const AccessContextPanel: React.FC<AccessContextPanelProps> = ({
  channel,
  members,
  presenceBySubject,
  approvals = [],
}) => {
  const t = useConversationText();
  const bots = useStore(botsStore);
  if (!channel) return null;

  const pendingApprovals = approvals.filter((a) => a.status === 'pending' && a.humanWaiting);

  return (
    <aside
      data-testid="access-context-panel"
      aria-label={t('conversations.accessContext')}
      className="hidden w-[248px] shrink-0 flex-col border-l border-zv-line bg-zv-surface/40 text-zv-primary lg:flex"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-zv-line px-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
          {t('conversations.accessContext')}
        </span>
        <span className="rounded-md border border-zv-line bg-zv-canvas px-1.5 py-0.5 text-[10px] font-medium text-zv-secondary">
          {channel.visibility}
        </span>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2.5 text-[11px] font-medium text-zv-muted">
            {t('conversations.members')} ({members.length})
          </h3>
          <ul className="space-y-1">
            {members.map((member) => {
              const key = `${member.memberType}:${member.memberId}`;
              const status = presenceBySubject.get(key) ?? 'offline';
              const isAgent = member.memberType === 'agent';
              const bot = isAgent
                ? bots.find((b) => b.id === member.memberId || b.name.toLowerCase() === member.memberId.toLowerCase())
                : undefined;
              const displayName = bot?.name ?? member.memberId;
              return (
                <li
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-zv-hover/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="relative inline-flex shrink-0">
                      <ConversationAvatar
                        kind={isAgent ? 'agent' : 'person'}
                        name={displayName}
                        size={24}
                        bot={bot}
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-zv-surface p-[1.5px]">
                        <PresenceBadge status={status} />
                      </span>
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium leading-tight text-zv-primary">
                        {displayName}
                      </div>
                      {isAgent && bot?.modelPreference ? (
                        <div className="truncate font-mono text-[10px] text-zv-muted">
                          {bot.modelPreference}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {isAgent && !bot?.modelPreference ? (
                    <span className="shrink-0 rounded border border-zv-line/80 bg-zv-canvas px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide text-zv-muted">
                      AI
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {pendingApprovals.length > 0 ? (
          <section className="border-t border-zv-line pt-4">
            <h3 className="mb-2 text-[11px] font-medium text-zv-muted">
              {t('conversations.pendingApprovals')}
            </h3>
            <HumanWaitIndicator pendingCount={pendingApprovals.length} />
          </section>
        ) : null}
      </div>
    </aside>
  );
};
