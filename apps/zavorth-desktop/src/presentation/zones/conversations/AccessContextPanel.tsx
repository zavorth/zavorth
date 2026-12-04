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
      className="hidden h-full w-64 shrink-0 flex-col border-l border-zv-line bg-zv-surface/40 px-4 py-3.5 text-xs text-zv-secondary lg:flex"
    >
      <div className="mb-4 flex items-center justify-between border-b border-zv-line pb-2.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
          {t('conversations.accessContext')}
        </h2>
        <span
          data-testid="context-visibility"
          className="rounded-full border border-zv-line bg-zv-canvas px-2 py-0.5 text-[10px] font-medium text-zv-secondary"
        >
          {channel.visibility}
        </span>
      </div>

      <div className="mb-5">
        <div className="mb-2 text-[11px] font-medium text-zv-muted">
          {t('conversations.members')} ({members.length})
        </div>
        <ul className="space-y-1">
          {members.map((member) => {
            const status = presenceBySubject.get(`${member.memberType}:${member.memberId}`) ?? 'offline';
            const initial = (member.memberId.trim()[0] ?? '?').toUpperCase();
            const isAgent = member.memberType === 'agent';
            return (
              <li
                key={`${member.memberType}:${member.memberId}`}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-zv-hover"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zv-sunken text-[10px] font-semibold text-zv-primary">
                    {initial}
                    <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-zv-canvas p-[1.5px]">
                      <PresenceBadge status={status} />
                    </span>
                  </span>
                  <span className="truncate text-[12.5px] font-medium text-zv-primary">
                    {member.memberId}
                  </span>
                </span>
                {isAgent ? (
                  <span className="rounded bg-zv-sunken px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-zv-muted">
                    AI
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {pendingApprovals.length > 0 ? (
        <div className="border-t border-zv-line pt-3">
          <div className="mb-2 text-[11px] font-medium text-zv-muted">
            {t('conversations.pendingApprovals')}
          </div>
          <HumanWaitIndicator pendingCount={pendingApprovals.length} />
        </div>
      ) : null}
    </aside>
  );
};
