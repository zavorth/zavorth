import React from 'react';
import { useConversationText } from './conversationsI18n';

export interface PinButtonProps {
  readonly pinned: boolean;
  readonly disabled?: boolean;
  readonly onToggle: () => void;
}

export const PinButton: React.FC<PinButtonProps> = ({ pinned, disabled = false, onToggle }) => {
  const t = useConversationText();
  const label = pinned ? t('conversations.unpin') : t('conversations.pin');
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={pinned}
      aria-label={label}
      className="rounded px-2 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
    >
      {pinned ? t('conversations.pinned') : t('conversations.pin')}
    </button>
  );
};
