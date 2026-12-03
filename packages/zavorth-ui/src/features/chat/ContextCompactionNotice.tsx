import React from 'react';
import type { CompactionNoticeState } from '@zavorth/core';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface ContextCompactionNoticeProps {
  readonly state: CompactionNoticeState;
}

export const ContextCompactionNotice: React.FC<ContextCompactionNoticeProps> = ({ state }) => {
  const t = useTranslator();
  if (!state.active) {
    return null;
  }

  return (
    <div
      data-testid="context-compaction-notice"
      role="status"
      className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] text-[11px] text-[var(--zv-alias-text-muted)]"
    >
      <Icon name="chrome.history" size={13} />
      <span>{t('chat.compaction.notice', { tokens: state.tokensSummarized })}</span>
    </div>
  );
};
