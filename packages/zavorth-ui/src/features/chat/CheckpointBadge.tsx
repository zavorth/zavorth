import React from 'react';
import type { CheckpointRecord } from '@zavorth/core';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface CheckpointBadgeProps {
  readonly checkpoint: CheckpointRecord;
  readonly onRestore?: (checkpointId: string) => void;
}

export const CheckpointBadge: React.FC<CheckpointBadgeProps> = ({ checkpoint, onRestore }) => {
  const t = useTranslator();

  return (
    <div
      data-testid={`checkpoint-badge-${checkpoint.id}`}
      className="inline-flex items-center gap-2 px-2 py-1 rounded-md border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] text-[11px] text-[var(--zv-alias-text-muted)]"
    >
      <Icon name="chrome.history" size={12} />
      <span>{checkpoint.label ?? t('chat.checkpoint.label', { id: checkpoint.id })}</span>
      {onRestore && (
        <button
          type="button"
          data-testid={`checkpoint-restore-${checkpoint.id}`}
          onClick={() => onRestore(checkpoint.id)}
          className="text-[var(--zv-alias-accent-solid)] hover:underline font-medium"
        >
          {t('chat.checkpoint.restore')}
        </button>
      )}
    </div>
  );
};
