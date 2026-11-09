import React, { useState } from 'react';
import {
  IconDeviceDesktop,
  IconFolder,
  IconFileDiff,
  IconChevronRight,
  IconArrowsMaximize,
  IconX,
} from '@tabler/icons-react';

export interface SessionDetailsCardProps {
  readonly onClose?: () => void;
}

export const SessionDetailsCard: React.FC<SessionDetailsCardProps> = ({ onClose }) => {
  const [isRemoteControlOn, setIsRemoteControlOn] = useState(true);

  return (
    <div className="flex-1 bg-[#161519] border-t border-[#23222a] p-3.5 flex flex-col gap-3 select-none text-[12px] overflow-y-auto scrollbar-none">
      {/* Environment Section (Claude Desktop Screenshot 7 Exact) */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold text-[#6e6b78] uppercase tracking-wider">
          Environment
        </span>
        <div className="flex flex-col gap-1 text-[12px] text-[#f0edf5]">
          <div className="flex items-center gap-2 py-0.5">
            <IconDeviceDesktop size={14} className="text-[#8c8998]" />
            <span>This computer</span>
          </div>
          <div className="flex items-center gap-2 py-0.5 text-[#8c8998] hover:text-[#f0edf5] cursor-pointer transition-colors">
            <IconFolder size={14} />
            <span>Choose folder...</span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8c8998]">Remote Control</span>
            <button
              onClick={() => setIsRemoteControlOn(!isRemoteControlOn)}
              className={`w-7 h-4 rounded-full transition-colors relative p-0.5 ${
                isRemoteControlOn ? 'bg-[#388bfd]' : 'bg-[#2a2933]'
              }`}
            >
              <div
                className={`w-3 h-3 rounded-full bg-white transition-transform ${
                  isRemoteControlOn ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Context Section (Claude Desktop Screenshot 7 Exact) */}
      <div className="flex flex-col gap-1.5 pt-1 border-t border-[#23222a]">
        <div className="flex items-center justify-between text-[11.5px]">
          <div className="flex items-center gap-1 font-semibold text-[#6e6b78] uppercase tracking-wider">
            <span>Context</span>
            <IconChevronRight size={11} />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[#a09da8] text-[11px]">12%</span>
            <div className="w-16 h-1.5 rounded-full bg-[#2a2933] overflow-hidden">
              <div className="w-[12%] h-full bg-[#a09da8] rounded-full" />
            </div>
          </div>
        </div>
      </div>

      {/* Connectors Section (Claude Desktop Screenshot 7 Exact) */}
      <div className="flex flex-col gap-1.5 pt-1 border-t border-[#23222a]">
        <span className="text-[11px] font-semibold text-[#6e6b78] uppercase tracking-wider">
          Connectors
        </span>
        <div className="flex flex-col gap-1.5 text-[12px]">
          <div className="flex items-center justify-between">
            <span className="text-[#8c8998]">Cloudflare</span>
            <button className="text-[11px] text-[#e5a93c] hover:underline font-medium">
              Authenticate
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#8c8998]">Bambu x2d</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#8c8998]">Context7</span>
          </div>
          <button className="text-[11px] text-[#6e6b78] hover:text-[#a09da8] text-left transition-colors pt-0.5">
            Show more
          </button>
        </div>
      </div>

      {/* Changes Section */}
      <div className="p-2.5 bg-[#1e1d24] border border-[#2c2b36] rounded-xl flex items-center justify-between mt-1">
        <div className="flex flex-col gap-0.5">
          <span className="text-[10.5px] font-medium text-[#6e6b78] uppercase tracking-wider">
            Changes
          </span>
          <div className="flex items-center gap-2 text-[11.5px]">
            <IconFileDiff size={14} className="text-[#8c8998]" />
            <span className="text-[#22c55e] font-mono font-medium">+4</span>
            <span className="text-[#f43f5e] font-mono font-medium">-2</span>
            <span className="text-[#8c8998]">3 files</span>
          </div>
        </div>

        <button className="px-2.5 py-1 rounded-lg border border-[#302f3a] bg-transparent hover:bg-[#25242d] text-[#f0edf5] text-[11.5px] font-medium transition-colors shadow-sm">
          Review
        </button>
      </div>

      {/* Usage Box */}
      <div className="p-2.5 bg-[#1e1d24] border border-[#2c2b36] rounded-xl flex flex-col gap-1.5">
        <span className="text-[10.5px] font-medium text-[#6e6b78] uppercase tracking-wider">
          Usage
        </span>
        <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-[11.5px]">
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Turns:</span>
            <span className="font-mono text-[#f0edf5]">2</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Steps:</span>
            <span className="font-mono text-[#f0edf5]">21</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Speed:</span>
            <span className="font-mono text-[#f0edf5]">219 tok/s</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Tokens:</span>
            <span className="font-mono text-[#f0edf5]">915K</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Cache hit:</span>
            <span className="font-mono text-[#f0edf5]">94%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6e6b78]">Context:</span>
            <span className="font-mono text-[#f0edf5]">12%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
