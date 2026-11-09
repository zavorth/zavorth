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
  IconDots,
} from '@tabler/icons-react';

export interface DevPreviewPaneProps {
  readonly onClose?: () => void;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({ onClose }) => {
  const [url, setUrl] = useState('http://localhost:5174/feed');
  const [tabTitle, setTabTitle] = useState('Feed Quantitativo');
  const [isPicking, setIsPicking] = useState(false);

  return (
    <div className="h-full flex flex-col bg-[#161519] select-none text-[12px] overflow-hidden">
      {/* Top Tab Bar (Harness Studio app-dark.png Exact) */}
      <div className="h-8 px-2 bg-[#141316] border-b border-[#23222a] flex items-center justify-between shrink-0">
        {/* Tab Group */}
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-t-md text-[11.5px] font-medium bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]">
            <IconWorld size={12} className="text-[#8e8b9d]" />
            <span className="truncate max-w-[160px]">{tabTitle}</span>
            <button className="text-[10px] text-[#6c6978] hover:text-[#ededef] ml-0.5" title="Close tab">
              ✕
            </button>
          </div>

          <button
            className="p-1 rounded text-[#6c6978] hover:text-[#ededef] hover:bg-[#1e1d24] transition-colors"
            title="New tab"
          >
            <IconPlus size={12} />
          </button>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 text-[#6c6978]">
          <button className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded" title="Split pane">
            <IconLayoutColumns size={12} />
          </button>
          <button className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded" title="More options">
            <IconDots size={12} />
          </button>
          <button className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded" title="Expand">
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded"
              title="Close"
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation URL Bar (Harness Studio app-dark.png Exact) */}
      <div className="h-8 px-2.5 bg-[#18171d] border-b border-[#23222a] flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 text-[#6c6978]">
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Back">
            <IconArrowLeft size={12} />
          </button>
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Forward">
            <IconArrowRight size={12} />
          </button>
          <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Reload">
            <IconRefresh size={12} />
          </button>
        </div>

        {/* URL Input */}
        <div className="flex-1 h-6 bg-[#141317] border border-[#262530] rounded-md px-2 flex items-center justify-between text-[#ededef]">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-[#c4c1d2] placeholder-[#646174]"
          />
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-[#6c6978] hover:text-[#ededef] p-0.5 ml-1 shrink-0"
            title="Open in external browser"
          >
            <IconExternalLink size={11} />
          </a>
        </div>

        {/* Element Picker (Harness Studio DevPreview Exact) */}
        <button
          onClick={() => setIsPicking(!isPicking)}
          className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
            isPicking
              ? 'bg-[#388bfd] text-white border-transparent'
              : 'bg-[#1f1e26] text-[#8e8b9d] border-[#2c2b36] hover:text-[#ededef]'
          }`}
          title="Pick an element on page for agent"
        >
          <IconCrosshair size={11} />
          <span>Pick</span>
        </button>
      </div>

      {/* Browser Viewport Canvas (Harness Studio Clean Layout) */}
      <div className="flex-1 bg-[#100f13] relative overflow-hidden flex flex-col items-center justify-center p-4">
        {/* Real dev server iframe or clean empty state */}
        <div className="w-full h-full rounded-lg border border-[#23222a] bg-[#141318] overflow-hidden flex flex-col">
          <div className="h-6 px-3 bg-[#18171d] border-b border-[#23222a] flex items-center justify-between text-[10.5px] text-[#6c6978]">
            <span className="font-mono">localhost:5174/feed</span>
            <span className="text-[#4ade80] font-mono">200 OK · 42ms</span>
          </div>
          <iframe
            src="about:blank"
            title="DevPreview"
            className="flex-1 w-full border-0 bg-[#121115]"
          />
        </div>
      </div>
    </div>
  );
};
