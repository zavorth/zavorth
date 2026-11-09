import React from 'react';
import {
  IconGitBranch,
  IconFolder,
  IconShieldLock,
  IconArrowRight,
  IconX,
} from '@tabler/icons-react';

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
    <div className="relative overflow-hidden bg-gradient-to-b from-[#1b1c22] to-[#17181d] border border-[#282a34] hover:border-[#383a48] rounded-xl p-4 shadow-xl transition-all duration-200 text-left select-none my-3 group">
      {/* Top Header: Badge & Branch Chip */}
      <div className="flex items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-[#3b82f6]/10 border border-[#3b82f6]/30 flex items-center justify-center text-[#3b82f6]">
            <IconGitBranch size={13} />
          </div>
          <span className="text-[11px] font-medium tracking-wide uppercase text-[#8c8e98]">
            Subagent Worktree Dispatch
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-[#20222a] border border-[#2b2d38] font-mono text-[10.5px] text-[#9da0ac]">
            {branchName}
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 text-[#676974] hover:text-[#ededef] rounded transition-colors"
              title="Dismiss"
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Title & Concise Brief */}
      <div className="flex flex-col gap-1 py-1">
        <h4 className="text-[13.5px] font-semibold text-[#ededef] tracking-tight">
          {title}
        </h4>
        <p className="text-[12px] leading-relaxed text-[#9da0ac]">
          {brief}
        </p>
      </div>

      {/* Scope Chips */}
      <div className="flex items-center gap-2 pt-1 text-[11px] text-[#676974] font-mono">
        <div className="flex items-center gap-1 bg-[#141519] px-2 py-0.5 rounded border border-[#22242c]">
          <IconFolder size={12} className="text-[#676974]" />
          <span>{worktreePath}</span>
        </div>
        <div className="flex items-center gap-1 bg-[#141519] px-2 py-0.5 rounded border border-[#22242c]">
          <IconShieldLock size={12} className="text-[#10b981]" />
          <span className="text-[#8c8e98]">Isolated sandbox</span>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex items-center justify-between pt-3 mt-1 border-t border-[#23252f]">
        <button
          onClick={onDoItHere}
          className="text-[12px] text-[#80828e] hover:text-[#ededef] transition-colors font-medium px-1"
        >
          Run in this session
        </button>

        <button
          onClick={onStart}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#3b82f6] hover:bg-[#2563eb] text-white text-[12px] font-medium transition-all shadow-md shadow-[#3b82f6]/20 active:scale-[0.98]"
        >
          <span>Spawn Worktree</span>
          <IconArrowRight size={13} />
        </button>
      </div>
    </div>
  );
};
