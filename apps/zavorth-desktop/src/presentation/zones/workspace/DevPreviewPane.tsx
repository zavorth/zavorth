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
  IconTerminal2,
} from '@tabler/icons-react';

export interface DevPreviewPaneProps {
  readonly onClose?: () => void;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({ onClose }) => {
  const [activePaneTab, setActivePaneTab] = useState<'browser' | 'terminal'>('browser');
  const [url, setUrl] = useState('quantbrasil.com.br/feed');
  const [isPicking, setIsPicking] = useState(false);

  return (
    <div className="flex-1 h-full flex flex-col bg-[#161519] border-l border-[#23222a] select-none text-[12px] overflow-hidden">
      {/* Top Tab Bar (Claude Desktop Exact) */}
      <div className="h-8 px-2 bg-[#141316] border-b border-[#23222a] flex items-center justify-between">
        {/* Tab Group */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActivePaneTab('browser')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-t-md text-[12px] font-medium transition-colors ${
              activePaneTab === 'browser'
                ? 'bg-[#1e1d24] text-[#f0edf5] border-t border-x border-[#2c2b36]'
                : 'text-[#8c8998] hover:text-[#f0edf5]'
            }`}
          >
            <IconWorld size={13} className="text-[#8c8998]" />
            <span className="truncate max-w-[140px]">Feed Quantitativo</span>
            <span className="text-[10px] text-[#6e6b78]">✕</span>
          </button>

          <button
            onClick={() => setActivePaneTab('terminal')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-t-md text-[12px] font-medium transition-colors ${
              activePaneTab === 'terminal'
                ? 'bg-[#1e1d24] text-[#f0edf5] border-t border-x border-[#2c2b36]'
                : 'text-[#8c8998] hover:text-[#f0edf5]'
            }`}
          >
            <IconTerminal2 size={13} className="text-[#8c8998]" />
            <span>Terminal</span>
            <IconPlus size={11} className="text-[#6e6b78]" />
          </button>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 text-[#8c8998]">
          <button className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded" title="Split Pane">
            <IconLayoutColumns size={13} />
          </button>
          <button className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded" title="Expand">
            <IconArrowsMaximize size={13} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded"
              title="Close"
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {activePaneTab === 'browser' ? (
        <>
          {/* Navigation URL Bar (Claude Desktop Exact) */}
          <div className="h-9 px-3 bg-[#18171c] border-b border-[#23222a] flex items-center gap-2">
            <div className="flex items-center gap-1 text-[#6e6b78]">
              <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Back">
                <IconArrowLeft size={13} />
              </button>
              <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Forward">
                <IconArrowRight size={13} />
              </button>
              <button className="p-1 hover:text-[#f0edf5] rounded transition-colors" title="Reload">
                <IconRefresh size={13} />
              </button>
            </div>

            {/* URL Input */}
            <div className="flex-1 h-6 bg-[#1e1d24] border border-[#2c2b36] rounded-md px-2 flex items-center justify-between text-[#f0edf5]">
              <span className="font-mono text-[11.5px] truncate text-[#a09da8]">{url}</span>
              <a
                href={`https://${url}`}
                target="_blank"
                rel="noreferrer"
                className="text-[#6e6b78] hover:text-[#f0edf5] p-0.5"
                title="Open in external browser"
              >
                <IconExternalLink size={12} />
              </a>
            </div>

            {/* Element Picker */}
            <button
              onClick={() => setIsPicking(!isPicking)}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11.5px] font-medium border transition-colors ${
                isPicking
                  ? 'bg-[#388bfd] text-white border-transparent'
                  : 'bg-[#201f26] text-[#8c8998] border-[#2c2b36] hover:text-[#f0edf5]'
              }`}
            >
              <IconPointer size={12} />
              <span>Pick</span>
            </button>
          </div>

          {/* Browser Content Canvas */}
          <div className="flex-1 bg-[#121114] relative overflow-hidden flex flex-col justify-between p-4 select-none">
            {/* Feed Quantitativo Preview (Screenshot 4 Parity) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#23222a]">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-[#22c55e]/10 flex items-center justify-center text-[#22c55e]">
                    📈
                  </div>
                  <span className="font-semibold text-[#f0edf5] text-[13px]">Feed Quantitativo</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#6e6b78]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f43f5e]" />
                  <span>Desconectado</span>
                </div>
              </div>

              {/* Data Rows */}
              <div className="flex flex-col gap-2 font-mono text-[11.5px]">
                <div className="flex items-center justify-between p-2 rounded-lg bg-[#18171c] border border-[#23222a]">
                  <span className="text-[#8c8998]">WINFUT</span>
                  <span className="text-[#f0edf5] font-semibold">170.720</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-[#18171c] border border-[#23222a]">
                  <span className="text-[#8c8998]">WDOFUT</span>
                  <span className="text-[#f0edf5] font-semibold">5.529</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-[#18171c] border border-[#23222a]">
                  <span className="text-[#8c8998]">PETR4</span>
                  <span className="text-[#f0edf5] font-semibold">45,36</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-[#18171c] border border-[#23222a]">
                  <span className="text-[#8c8998]">VALE3</span>
                  <span className="text-[#f0edf5] font-semibold">64,04</span>
                </div>
              </div>
            </div>

            <div className="text-center text-[11px] text-[#6e6b78] pt-2">
              Dev server running on port 5174
            </div>
          </div>
        </>
      ) : (
        /* Terminal Canvas */
        <div className="flex-1 bg-[#121114] p-3 font-mono text-[11.5px] text-[#22c55e] flex flex-col gap-1 overflow-y-auto">
          <div className="text-[#8c8998]">~ sovereign-desktop (zavorth-workspace)</div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#388bfd]">$</span>
            <span className="text-[#f0edf5]">npm run dev</span>
          </div>
          <div className="text-[#8c8998]">vite v6.2.0 dev server running at:</div>
          <div className="text-[#388bfd]">&gt; Local: http://localhost:5174/</div>
          <div className="text-[#8c8998]">&gt; Network: use --host to expose</div>
          <div className="text-[#22c55e] pt-1">ready in 184ms.</div>
        </div>
      )}
    </div>
  );
};
