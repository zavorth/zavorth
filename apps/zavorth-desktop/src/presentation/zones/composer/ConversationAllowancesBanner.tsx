import React from 'react';
import { useStore } from '@nanostores/react';
import { IconShieldCheck, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $conversationAllowances,
  revokeConversationAllowance,
} from '@/core/approval/ConversationAllowancesStore';

export interface ConversationAllowancesBannerProps {
  readonly sessionId: string | null | undefined;
}

export const ConversationAllowancesBanner: React.FC<ConversationAllowancesBannerProps> = ({
  sessionId,
}) => {
  const t = useTranslator();
  const all = useStore($conversationAllowances);
  const items = sessionId ? (all[sessionId] ?? []) : [];

  if (!sessionId || items.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="conversation-allowances-banner"
      className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zv-line bg-zv-surface/85 backdrop-blur-md text-[11px]"
    >
      <span className="inline-flex items-center gap-1 font-medium text-zv-muted shrink-0">
        <IconShieldCheck size={13} className="text-zv-accent" />
        <span>{t('approvals.allowances.activeLabel')}</span>
      </span>

      {items.map((item) => (
        <span
          key={item.id}
          data-testid={`conversation-allowance-pill-${item.toolName}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-raised px-2 py-0.5 text-zv-primary"
        >
          <span className="max-w-[200px] truncate">{item.scopeLabel}</span>
          <button
            type="button"
            onClick={() => revokeConversationAllowance(sessionId, item.id)}
            data-testid={`revoke-allowance-${item.id}`}
            title={t('approvals.allowances.turnOff')}
            aria-label={t('approvals.allowances.turnOff')}
            className="inline-flex items-center gap-0.5 rounded-full px-1 py-0.25 text-[10px] font-medium text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <span>{t('approvals.allowances.turnOff')}</span>
            <IconX size={10} />
          </button>
        </span>
      ))}
    </div>
  );
};
