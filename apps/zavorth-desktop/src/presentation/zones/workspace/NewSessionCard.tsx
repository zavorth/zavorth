import React from 'react';
import { IconX } from '@tabler/icons-react';

export interface NewSessionCardProps {
  readonly title: string;
  readonly brief: string;
  readonly worktreePath?: string;
  readonly branchName?: string;
  readonly onDoItHere?: () => void;
  readonly onStart?: () => void;
  readonly onClose?: () => void;
}

export const NewSessionCard: React.FC<NewSessionCardProps> = ({
  title,
  brief,
  worktreePath = 'worktrees/wt-test-suite',
  branchName = 'feat/coverage-check',
  onDoItHere,
  onStart,
  onClose,
}) => {
  return (
    <div className="bg-[#1b1c21] border border-[#272932] rounded-xl p-3.5 my-3 text-left select-none transition-colors">
      {/* Top Header */}
      <div className="flex items-center justify-between text-[#6f717c] text-[11.5px] pb-1">
        <span>New session</span>
        {onClose && (
          <button
            onClick={onClose}
            className="p-0.5 hover:text-[#ededef] rounded transition-colors"
            title="Dismiss"
          >
            <IconX size={13} />
          </button>
        )}
      </div>

      {/* Title & Brief */}
      <div className="flex flex-col gap-1 py-1">
        <h4 className="text-[13.5px] font-medium text-[#ededef] leading-snug">
          {title}
        </h4>
        <p className="text-[12px] leading-relaxed text-[#8a8c98]">
          {brief}
        </p>
        <span className="text-[11px] font-mono text-[#62646f] pt-0.5">
          {branchName} · {worktreePath}
        </span>
      </div>

      {/* Harmonious Action Bar */}
      <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-[#23252d]">
        <span className="text-[11.5px] text-[#62646f]">Options</span>

        <div className="flex items-center gap-2">
          <button
            onClick={onDoItHere}
            className="px-2.5 py-1 rounded-md text-[#8a8c98] hover:text-[#ededef] hover:bg-[#23252d] text-[12px] transition-colors"
          >
            Do it here
          </button>
          <button
            onClick={onStart}
            className="px-3 py-1 rounded-md bg-[#ededef] hover:bg-white text-[#131416] text-[12px] font-medium transition-colors shadow-sm"
          >
            Start
          </button>
        </div>
      </div>
    </div>
  );
};
