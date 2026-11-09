import React from 'react';
import { IconX } from '@tabler/icons-react';

export interface NewSessionCardProps {
  readonly title: string;
  readonly brief: string;
  readonly worktreeInfo: string;
  readonly onDoItHere?: () => void;
  readonly onStart?: () => void;
  readonly onClose?: () => void;
}

export const NewSessionCard: React.FC<NewSessionCardProps> = ({
  title,
  brief,
  worktreeInfo,
  onDoItHere,
  onStart,
  onClose,
}) => {
  return (
    <div className="bg-[#1a1b20] border border-[#2b2d36] rounded-2xl p-4 shadow-xl flex flex-col gap-2.5 my-2 text-left select-none">
      {/* Header */}
      <div className="flex items-center justify-between text-[#676974] text-[12px]">
        <span>New session</span>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1 hover:text-[#ededef] rounded transition-colors"
            title="Dismiss"
          >
            <IconX size={13} />
          </button>
        )}
      </div>

      {/* Title & Brief */}
      <div className="flex flex-col gap-1">
        <h4 className="text-[14px] font-semibold text-[#ededef] leading-snug">
          {title}
        </h4>
        <p className="text-[12.5px] leading-relaxed text-[#9da0ac] line-clamp-2">
          {brief}
        </p>
        <span className="text-[11px] font-mono text-[#676974] pt-0.5">
          {worktreeInfo}
        </span>
      </div>

      {/* Actions Row */}
      <div className="flex items-center justify-between pt-1">
        <button className="text-[12px] text-[#676974] hover:text-[#9da0ac] transition-colors">
          Options
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={onDoItHere}
            className="px-3 py-1.5 rounded-lg bg-[#252731] hover:bg-[#2e303c] text-[#ededef] text-[12px] font-medium transition-colors"
          >
            Do it here
          </button>
          <button
            onClick={onStart}
            className="px-4 py-1.5 rounded-lg bg-[#ededef] hover:bg-white text-[#131416] text-[12px] font-semibold transition-colors shadow-sm"
          >
            Start
          </button>
        </div>
      </div>
    </div>
  );
};
