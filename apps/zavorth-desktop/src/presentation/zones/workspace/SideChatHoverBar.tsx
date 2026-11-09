import React from 'react';
import { IconMessagePlus, IconArrowBackUp } from '@tabler/icons-react';

export interface SideChatHoverBarProps {
  readonly onStartSideChat?: () => void;
  readonly onReply?: () => void;
}

export const SideChatHoverBar: React.FC<SideChatHoverBarProps> = ({
  onStartSideChat,
  onReply,
}) => {
  return (
    <div className="flex items-center gap-1 bg-[#201f26] border border-[#2a2933] rounded-lg px-1 py-0.5 shadow-md text-[10.5px] text-[#8e8b9a] select-none w-fit mb-1">
      <button
        onClick={onStartSideChat}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#282732] hover:text-[#dcd9e8] transition-colors"
      >
        <IconMessagePlus size={11} className="text-[#6c6978]" />
        <span>Start a side chat</span>
      </button>

      <span className="w-[1px] h-2.5 bg-[#2a2933] mx-0.5" />

      <button
        onClick={onReply}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#282732] hover:text-[#dcd9e8] transition-colors"
      >
        <IconArrowBackUp size={11} className="text-[#6c6978]" />
        <span>Reply</span>
      </button>
    </div>
  );
};
