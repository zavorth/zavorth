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
    <div className="h-full bg-[#161519] border-t border-[#23222a] flex flex-col select-none text-[12px] overflow-hidden">
      {/* Pane Header (Harness Studio app-dark.png Exact) */}
      <div className="h-8 px-3.5 border-b border-[#23222a] flex items-center justify-between shrink-0 bg-[#141316]">
        <span className="font-medium text-[#ededef] text-[12px]">Session</span>
        <div className="flex items-center gap-1 text-[#6c6978]">
          <button
            className="p-1 rounded hover:text-[#ededef] hover:bg-[#1e1d24] transition-colors"
            title="Expand"
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded hover:text-[#ededef] hover:bg-[#1e1d24] transition-colors"
              title="Close"
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Pane Scrollable Content */}
      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
        {/* Card 1: Environment (Harness Studio Exact) */}
        <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
          <div className="font-medium text-[#ededef] text-[12px]">Environment</div>
          <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px]">
            <IconDeviceDesktop size={13} className="text-[#6c6978] shrink-0" />
            <span>This computer</span>
          </div>
          <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px] truncate">
            <IconFolder size={13} className="text-[#6c6978] shrink-0" />
            <span className="truncate">zavorth-workspace <span className="text-[#646174]">· ~/DEV WORKSPACE/Projetos/Zavorth</span></span>
          </div>
          <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px]">
            <IconGitBranch size={13} className="text-[#6c6978] shrink-0" />
            <span className="font-mono text-[11px] text-[#9a97a8]">feat/zavorth-desktop-sovereign-cleanroom</span>
          </div>
        </div>

        {/* Card 2: Changes (Harness Studio session-usage.png Exact) */}
        <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
          <div className="font-medium text-[#ededef] text-[12px]">Changes</div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11.5px]">
              <IconFileDiff size={14} className="text-[#6c6978]" />
              <span className="text-[#4ade80] font-mono font-medium">+4</span>
              <span className="text-[#f87171] font-mono font-medium">−2</span>
              <span className="text-[#8e8b9d]">3 files</span>
            </div>
            <button className="px-2.5 py-0.5 rounded-md border border-[#302f3c] bg-[#1f1e26] hover:bg-[#282733] text-[#ededef] text-[11px] font-medium transition-colors">
              Review
            </button>
          </div>
        </div>

        {/* Card 3: Usage (Harness Studio session-usage.png Exact) */}
        <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
          <div className="font-medium text-[#ededef] text-[12px]">Usage</div>
          <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Turns:</span>
              <span className="font-mono text-[#ededef] tabular-nums">2</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Steps:</span>
              <span className="font-mono text-[#ededef] tabular-nums">21</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Speed:</span>
              <span className="font-mono text-[#ededef] tabular-nums">219 tok/s</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Tokens:</span>
              <span className="font-mono text-[#ededef] tabular-nums">915K</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Cache hit:</span>
              <span className="font-mono text-[#ededef] tabular-nums">94%</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-[#6c6978]">Context used:</span>
              <span className="font-mono text-[#ededef] tabular-nums">12%</span>
            </div>
          </div>
        </div>

        {/* Card 4: Background tasks (Harness Studio client.js Exact) */}
        <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-1.5 bg-[#18171d]">
          <div className="font-medium text-[#ededef] text-[12px]">Background tasks</div>
          <div className="text-[11px] text-[#6c6978] py-0.5">
            Nothing running in the background
          </div>
        </div>
      </div>
    </div>
  );
};
