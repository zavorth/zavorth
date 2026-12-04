import React from 'react';
import type { PresenceStatus } from '@zavorth/gateway-client-core';
import { useConversationText, type ConversationMessageKey } from './conversationsI18n';

export interface PresenceBadgeProps {
  readonly status: PresenceStatus;
  readonly showLabel?: boolean;
}

const STATUS_DOT_CLASSES: Readonly<Record<PresenceStatus, string>> = {
  online: 'bg-zv-success-solid motion-safe:animate-pulse',
  away: 'bg-zv-warning-solid opacity-80',
  busy: 'bg-zv-danger-solid',
  hidden: 'bg-zv-muted opacity-60',
  offline: 'bg-zv-muted opacity-45',
};

const STATUS_KEYS: Readonly<Record<PresenceStatus, ConversationMessageKey>> = {
  online: 'conversations.presence.online',
  away: 'conversations.presence.away',
  busy: 'conversations.presence.busy',
  hidden: 'conversations.presence.hidden',
  offline: 'conversations.presence.offline',
};

export const PresenceBadge: React.FC<PresenceBadgeProps> = ({ status, showLabel = false }) => {
  const t = useConversationText();
  const label = t(STATUS_KEYS[status]);
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs"
      role="status"
      aria-label={label}
      data-presence-status={status}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-2 w-2 rounded-full ${STATUS_DOT_CLASSES[status]}`}
      />
      {showLabel ? <span>{label}</span> : <span className="sr-only">{label}</span>}
    </span>
  );
};
