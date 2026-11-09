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
    <div className="flex-1 bg-[#16171a] border-t border-[#22242a] p-4 flex flex-col gap-3 select-none text-[12px]">
      {/* Header */}
      <div className="flex items-center justify-between text-[#80828e]">
        <span className="font-semibold text-[#ededef] text-[12.5px]">Session</span>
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
      <div className="p-3 bg-[#1a1b20] border border-[#262830] rounded-xl flex flex-col gap-2">
        <span className="text-[11px] font-medium text-[#676974] uppercase tracking-wider">
          Environment
        </span>
        <div className="flex flex-col gap-1.5 text-[12px] text-[#ededef]">
          <div className="flex items-center gap-2">
            <IconDeviceDesktop size={14} className="text-[#676974]" />
            <span>This computer</span>
          </div>
          <div className="flex items-center gap-2">
            <IconFolder size={14} className="text-[#676974]" />
            <span>zavorth-workspace</span>
          </div>
          <div className="flex items-center gap-2">
            <IconGitBranch size={14} className="text-[#676974]" />
            <span>main</span>
          </div>
        </div>
      </div>

      {/* Changes Box */}
      <div className="p-3 bg-[#1a1b20] border border-[#262830] rounded-xl flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#676974] uppercase tracking-wider">
            Changes
          </span>
          <div className="flex items-center gap-2 text-[12px]">
            <IconFileDiff size={14} className="text-[#676974]" />
            <span className="text-[#10b981] font-mono font-medium">+4</span>
            <span className="text-[#f43f5e] font-mono font-medium">-2</span>
            <span className="text-[#80828e]">3 files</span>
          </div>
        </div>

        <button className="px-2.5 py-1 rounded-md bg-[#252730] hover:bg-[#2f313c] text-[#ededef] text-[11.5px] font-medium transition-colors">
          Review
        </button>
      </div>

      {/* Usage Box */}
      <div className="p-3 bg-[#1a1b20] border border-[#262830] rounded-xl flex flex-col gap-2">
        <span className="text-[11px] font-medium text-[#676974] uppercase tracking-wider">
          Usage
        </span>
        <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[12px]">
          <div className="flex justify-between">
            <span className="text-[#676974]">Turns:</span>
            <span className="font-mono text-[#ededef]">2</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Steps:</span>
            <span className="font-mono text-[#ededef]">21</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Speed:</span>
            <span className="font-mono text-[#ededef]">219 tok/s</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Tokens:</span>
            <span className="font-mono text-[#ededef]">915K</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Cache hit:</span>
            <span className="font-mono text-[#ededef]">94%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#676974]">Context used:</span>
            <span className="font-mono text-[#ededef]">5%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
