import React, { useState } from 'react';
import {
  IconWorld,
  IconArrowLeft,
  IconArrowRight,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconPlus,
  IconLayoutColumns,
  IconCrosshair,
} from '@tabler/icons-react';

export interface DevPreviewPaneProps {
  readonly onClose?: () => void;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({ onClose }) => {
  const [url, setUrl] = useState('http://localhost:5174');
  const [isPicking, setIsPicking] = useState(false);

  return (
    <div className="flex-1 h-full flex flex-col bg-[#16171a] border-l border-[#22242a] select-none text-[12px] overflow-hidden">
      {/* Top Browser Tab Bar */}
      <div className="h-8 px-2 bg-[#131416] border-b border-[#22242a] flex items-center justify-between">
        {/* Active Tab */}
        <div className="flex items-center gap-1.5 px-3 py-1 bg-[#1a1b20] border-t border-x border-[#262830] rounded-t-md text-[#ededef] text-[12px] font-medium max-w-[240px]">
          <IconWorld size={13} className="text-[#3b82f6] shrink-0" />
          <span className="truncate">Local Preview (5174)</span>
          <button className="p-0.5 text-[#676974] hover:text-[#ededef] rounded ml-1">
            <IconX size={11} />
          </button>
        </div>

        {/* Tab Bar Actions */}
        <div className="flex items-center gap-0.5 text-[#80828e]">
          <button className="p-1 hover:text-[#ededef] hover:bg-[#202228] rounded" title="New Tab">
            <IconPlus size={13} />
          </button>
          <button className="p-1 hover:text-[#ededef] hover:bg-[#202228] rounded" title="Split Pane">
            <IconLayoutColumns size={13} />
          </button>
          <button className="p-1 hover:text-[#ededef] hover:bg-[#202228] rounded" title="Expand">
            <IconArrowsMaximize size={13} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:text-[#ededef] hover:bg-[#202228] rounded"
              title="Close Browser"
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation URL Bar */}
      <div className="h-9 px-3 bg-[#16171a] border-b border-[#22242a] flex items-center gap-2">
        <div className="flex items-center gap-1 text-[#676974]">
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Back">
            <IconArrowLeft size={13} />
          </button>
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Forward">
            <IconArrowRight size={13} />
          </button>
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Reload">
            <IconRefresh size={13} />
          </button>
        </div>

        {/* URL Input */}
        <div className="flex-1 h-6 bg-[#1a1b20] border border-[#262830] rounded-md px-2 flex items-center justify-between text-[#ededef]">
          <span className="font-mono text-[11.5px] truncate text-[#9da0ac]">{url}</span>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-[#676974] hover:text-[#ededef] p-0.5"
            title="Open in default browser"
          >
            <IconExternalLink size={12} />
          </a>
        </div>

        {/* Pick Element Button */}
        <button
          onClick={() => setIsPicking(!isPicking)}
          className={`h-6 px-2 rounded-md flex items-center gap-1 text-[11.5px] font-medium transition-colors ${
            isPicking
              ? 'bg-[#3b82f6] text-white'
              : 'bg-[#202228] border border-[#2a2c34] text-[#9da0ac] hover:text-[#ededef]'
          }`}
          title="Pick an element in the page to inspect source code"
        >
          <IconCrosshair size={12} />
          <span>{isPicking ? 'Picking...' : 'Pick'}</span>
        </button>
      </div>

      {/* Frame Container */}
      <div className="flex-1 bg-[#101113] relative overflow-hidden flex flex-col items-center justify-center p-6 text-center select-none">
        {isPicking && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#1e2026] border border-[#3b82f6] text-[#ededef] text-[11px] font-medium shadow-xl flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#3b82f6] animate-pulse" />
            <span>Click any element to send source file:line to Zavorth</span>
          </div>
        )}

        <div className="max-w-xs flex flex-col items-center gap-3 text-[#676974]">
          <div className="w-12 h-12 rounded-2xl bg-[#16171a] border border-[#22242a] flex items-center justify-center text-[#80828e] shadow-sm">
            <IconWorld size={24} className="stroke-[1.5]" />
          </div>

          <div className="flex flex-col gap-1">
            <h4 className="text-[13px] font-semibold text-[#ededef]">
              Local App Preview
            </h4>
            <p className="text-[11.5px] leading-relaxed text-[#80828e]">
              Open your local dev server in this pane to pick elements, inspect styling, and test UI directly.
            </p>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button className="px-3 py-1.5 rounded-lg bg-[#202228] border border-[#2a2c34] hover:border-[#3e414d] text-[#ededef] text-[12px] font-medium transition-colors">
              Detect dev server
            </button>
            <span className="text-[11px] font-mono text-[#555761]">
              port 5174
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
