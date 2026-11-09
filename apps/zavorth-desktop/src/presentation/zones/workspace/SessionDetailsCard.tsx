import React from 'react';
import {
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconFileDiff,
  IconArrowsMaximize,
  IconX,
} from '@tabler/icons-react';

export interface SessionDetailsCardProps {
  readonly onClose?: () => void;
}

export const SessionDetailsCard: React.FC<SessionDetailsCardProps> = ({ onClose }) => {
  return (
    <div className="flex-1 bg-[#16171a] border-t border-[#22242a] p-3 flex flex-col gap-2.5 select-none text-[12px] overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between text-[#80828e]">
        <span className="font-semibold text-[#ededef] text-[12px]">Session</span>
        <div className="flex items-center gap-1">
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Expand">
            <IconArrowsMaximize size={13} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:text-[#ededef] rounded transition-colors"
              title="Close Session Card"
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Environment Box */}
      <div className="p-2.5 bg-[#1a1b20] border border-[#262830] rounded-xl flex flex-col gap-1.5">
        <span className="text-[10.5px] font-medium text-[#676974] uppercase tracking-wider">
          Environment
        </span>
        <div className="flex flex-col gap-1 text-[11.5px] text-[#ededef]">
          <div className="flex items-center gap-2">
            <IconDeviceDesktop size={13} className="text-[#676974]" />
            <span>This computer</span>
          </div>
          <div className="flex items-center gap-2">
            <IconFolder size={13} className="text-[#676974]" />
            <span>zavorth-workspace</span>
          </div>
          <div className="flex items-center gap-2">
            <IconGitBranch size={13} className="text-[#676974]" />
            <span>main</span>
          </div>
        </div>
      </div>

      {/* Changes Box (Harness Studio Exact) */}
      <div className="p-2.5 bg-[#1a1b20] border border-[#262830] rounded-xl flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-[10.5px] font-medium text-[#676974] uppercase tracking-wider">
            Changes
          </span>
          <div className="flex items-center gap-2 text-[11.5px]">
            <IconFileDiff size={14} className="text-[#676974]" />
            <span className="text-[#10b981] font-mono font-medium">+4</span>
            <span className="text-[#f43f5e] font-mono font-medium">-2</span>
            <span className="text-[#80828e]">3 files</span>
          </div>
        </div>

        <button className="px-2.5 py-1 rounded-lg border border-[#2a2c34] bg-transparent hover:bg-[#252731] text-[#ededef] text-[11.5px] font-medium transition-colors shadow-sm">
          Review
        </button>
      </div>

      {/* Usage Box (Harness Studio Exact) */}
      <div className="p-2.5 bg-[#1a1b20] border border-[#262830] rounded-xl flex flex-col gap-1.5">
        <span className="text-[10.5px] font-medium text-[#676974] uppercase tracking-wider">
          Usage
        </span>
        <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-[11.5px]">
          <div className="flex justify-between">
            <span className="text-[#676974]">Turns:</span>
            <span className="font-mono text-[#ededef]">1</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Steps:</span>
            <span className="font-mono text-[#ededef]">7</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Speed:</span>
            <span className="font-mono text-[#ededef]">293 tok/s</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Tokens:</span>
            <span className="font-mono text-[#ededef]">183K</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Cache hit:</span>
            <span className="font-mono text-[#ededef]">99%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Context used:</span>
            <span className="font-mono text-[#ededef]">3%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
