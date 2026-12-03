import React from 'react';
import type { Channel, ConversationMember, PresenceStatus } from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';
import { PresenceBadge } from './PresenceBadge';

export interface AccessContextPanelProps {
  readonly channel: Channel | null;
  readonly members: readonly ConversationMember[];
  readonly approvals?: readonly ConversationApprovalItem[];
  readonly presenceBySubject?: ReadonlyMap<string, PresenceStatus>;
}

export const AccessContextPanel: React.FC<AccessContextPanelProps> = ({
  channel,
  members,
  approvals = [],
  presenceBySubject = new Map(),
}) => {
  const t = useConversationText();
  if (!channel) return null;

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  return (
    <aside
      aria-label={t('conversations.accessContext')}
      data-testid="access-context-panel"
      className="hidden h-full w-64 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200 lg:flex"
    >
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
        {t('conversations.accessContext')}
      </h2>

      <div className="mb-4 space-y-1">
        <div className="text-zinc-400">{t('conversations.visibility')}</div>
        <div className="font-medium text-zinc-100" data-testid="context-visibility">
          {channel.visibility}
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-1.5 text-zinc-400">
          {t('conversations.members')} ({members.length})
        </div>
        <ul className="space-y-1">
          {members.map((member) => {
            const status = presenceBySubject.get(`${member.memberType}:${member.memberId}`) ?? 'offline';
            return (
              <li
                key={`${member.memberType}:${member.memberId}`}
                className="flex items-center justify-between gap-2 rounded bg-zinc-900/60 px-2 py-1"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <PresenceBadge status={status} />
                  <span className="truncate">{member.memberId}</span>
                </span>
                <span className="text-[10px] uppercase text-zinc-400">{member.memberType}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <div className="mb-1.5 text-zinc-400">{t('conversations.pendingApprovals')}</div>
        {pendingApprovals.length > 0 ? (
          <HumanWaitIndicator pendingCount={pendingApprovals.length} />
        ) : (
          <div className="text-zinc-500">{t('conversations.noPendingApprovals')}</div>
        )}
      </div>
    </aside>
  );
};
