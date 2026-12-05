import React from 'react';
import { IconPin, IconPinnedFilled } from '@tabler/icons-react';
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
      title={label}
      className={`inline-flex h-[26px] w-[26px] items-center justify-center rounded-full transition-colors disabled:opacity-50 ${
        pinned
          ? 'bg-zv-accent/12 text-zv-accent hover:bg-zv-accent/20'
          : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
      }`}
    >
      {pinned ? <IconPinnedFilled size={13.5} aria-hidden="true" /> : <IconPin size={13.5} stroke={1.7} aria-hidden="true" />}
      <span className="sr-only">{pinned ? t('conversations.pinned') : t('conversations.pin')}</span>
    </button>
  );
};
