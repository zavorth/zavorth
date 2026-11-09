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
    <div className="flex items-center gap-1 bg-[#25242d] border border-[#343240] rounded-xl px-1.5 py-1 shadow-xl text-[11.5px] font-medium text-[#c0bdd0] select-none w-fit mb-1">
      <button
        onClick={onStartSideChat}
        className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg hover:bg-[#302e3b] hover:text-[#f0edf5] transition-colors"
      >
        <IconMessagePlus size={13} className="text-[#8e8b9a]" />
        <span>Start a side chat</span>
      </button>

      <span className="w-[1px] h-3 bg-[#343240] mx-0.5" />

      <button
        onClick={onReply}
        className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg hover:bg-[#302e3b] hover:text-[#f0edf5] transition-colors"
      >
        <IconArrowBackUp size={13} className="text-[#8e8b9a]" />
        <span>Reply</span>
      </button>
    </div>
  );
};
