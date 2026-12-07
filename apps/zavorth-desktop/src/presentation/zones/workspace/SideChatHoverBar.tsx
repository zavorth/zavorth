import React from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconMessagePlus, IconArrowBackUp } from '@tabler/icons-react';

export interface SideChatHoverBarProps {
  readonly onStartSideChat?: () => void;
  readonly onReply?: () => void;
}

export const SideChatHoverBar: React.FC<SideChatHoverBarProps> = ({
  onStartSideChat,
  onReply,
}) => {
  const t = useTranslator();
  return (
    <div className="flex items-center gap-1 bg-zv-raised border border-zv-line rounded-lg px-1 py-0.5 shadow-zv-md text-[10.5px] text-zv-secondary select-none w-fit mb-1">
      <button
        onClick={onStartSideChat}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
      >
        <IconMessagePlus size={11} className="text-zv-muted" />
        <span>{t('workspace.sideChat.start')}</span>
      </button>

      <span className="w-[1px] h-2.5 bg-zv-overlay mx-0.5" />

      <button
        onClick={onReply}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
      >
        <IconArrowBackUp size={11} className="text-zv-muted" />
        <span>{t('conversations.ui.replyAction')}</span>
      </button>
    </div>
  );
};
