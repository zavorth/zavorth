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
  IconPointer,
  IconPencil,
} from '@tabler/icons-react';

export interface DevPreviewPaneProps {
  readonly onClose?: () => void;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({ onClose }) => {
  const [url, setUrl] = useState('http://127.0.0.1:5174');
  const [isPicking, setIsPicking] = useState(false);
  const [isAnnotating, setIsAnnotating] = useState(false);

  return (
    <div className="flex-1 h-full flex flex-col bg-[#16171a] border-l border-[#22242a] select-none text-[12px] overflow-hidden">
      {/* Top Browser Tab Bar */}
      <div className="h-8 px-2 bg-[#131416] border-b border-[#22242a] flex items-center justify-between">
        {/* Active Tab */}
        <div className="flex items-center gap-1.5 px-3 py-1 bg-[#1a1b20] border-t border-x border-[#262830] rounded-t-md text-[#ededef] text-[12px] font-medium max-w-[240px]">
          <IconWorld size={13} className="text-[#9da0ac] shrink-0" />
          <span className="truncate">Hello App</span>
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
      </div>

      {/* Frame Container with Floating Tool Pill (Harness Studio Exact) */}
      <div className="flex-1 bg-[#101113] relative overflow-hidden flex flex-col items-center justify-center p-6 text-center select-none">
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

        {/* Floating Tool Pill at Bottom (Harness Studio / Claude DevPreview exact) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 bg-[#1c1d22] border border-[#2a2c34] rounded-full px-2 py-1 shadow-2xl flex items-center gap-1.5 text-[#80828e]">
          <button
            onClick={() => {
              setIsPicking(!isPicking);
              setIsAnnotating(false);
            }}
            className={`p-1.5 rounded-full transition-colors ${
              isPicking ? 'bg-[#ededef] text-[#131416]' : 'hover:text-[#ededef] hover:bg-[#252731]'
            }`}
            title="Pick element (⌥⇧S)"
          >
            <IconPointer size={14} />
          </button>

          <button
            onClick={() => {
              setIsAnnotating(!isAnnotating);
              setIsPicking(false);
            }}
            className={`p-1.5 rounded-full transition-colors ${
              isAnnotating ? 'bg-[#ededef] text-[#131416]' : 'hover:text-[#ededef] hover:bg-[#252731]'
            }`}
            title="Annotate screenshot"
          >
            <IconPencil size={14} />
          </button>

          <span className="w-[1px] h-3 bg-[#2a2c34] mx-0.5" />

          <button
            onClick={() => {
              setIsPicking(false);
              setIsAnnotating(false);
            }}
            className="p-1.5 rounded-full hover:text-[#ededef] hover:bg-[#252731] transition-colors"
            title="Cancel"
          >
            <IconX size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
