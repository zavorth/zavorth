import React from 'react';
import { useStore } from '@nanostores/react';
import { IconTerminal2, IconWorld, IconMinus, IconSquare, IconX, IconCpu } from '@tabler/icons-react';
import { tokenBreakdownStore, calculateUsageRatio } from '@/core/tokens/TokenMeter';
import { getActiveSession } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts';

export const Titlebar: React.FC = () => {
  const tokenBreakdown = useStore(tokenBreakdownStore);
  const activeSession = getActiveSession();
  const usageRatio = calculateUsageRatio(tokenBreakdown);

  const handleWindowAction = (action: 'minimize' | 'maximize' | 'close') => {
    void desktopBridge.sendIpc(IPC_CHANNELS.WINDOW_CONTROL, { action });
  };

  return (
    <header className="h-9 w-full bg-[#18181b] border-b border-[#27272a] flex items-center justify-between px-3 select-none drag-region">
      {/* Left: App Branding & Project Info */}
      <div className="flex items-center gap-3 text-xs no-drag">
        <div className="flex items-center gap-1.5 font-semibold text-[#f4f4f5] tracking-tight">
          <div className="w-2.5 h-2.5 rounded-full bg-[#d97706]" />
          <span>Zavorth</span>
        </div>
        <span className="text-[#3f3f46]">/</span>
        <span className="text-[#a1a1aa] font-medium truncate max-w-[220px]">
          {activeSession?.title ?? 'Workspace'}
        </span>
        <span className="px-1.5 py-0.5 rounded bg-[#27272a] text-[#71717a] text-[10px] font-mono">
          git:main
        </span>
      </div>

      {/* Center: Dev Server & Runtime Status */}
      <div className="flex items-center gap-2 no-drag">
        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#202023] border border-[#27272a] text-[11px] text-[#a1a1aa]">
          <IconWorld size={13} className="text-[#10b981]" />
          <span>localhost:5174</span>
          <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
        </div>
      </div>

      {/* Right: Token Gauge & Window Controls */}
      <div className="flex items-center gap-3 no-drag">
        <div className="flex items-center gap-2 text-[11px] text-[#a1a1aa]">
          <IconCpu size={13} className="text-[#d97706]" />
          <span>
            {Math.round(tokenBreakdown.totalTokens / 1000)}k /{' '}
            {Math.round(tokenBreakdown.contextLimitTokens / 1000)}k ctx
          </span>
          <div className="w-16 h-1.5 rounded-full bg-[#27272a] overflow-hidden">
            <div
              className="h-full bg-[#d97706] transition-all duration-300"
              style={{ width: `${usageRatio.percentUsed}%` }}
            />
          </div>
        </div>

        {desktopBridge.isElectron && (
          <div className="flex items-center gap-1 border-l border-[#27272a] pl-2 ml-1">
            <button
              onClick={() => handleWindowAction('minimize')}
              className="p-1 text-[#71717a] hover:text-[#f4f4f5] hover:bg-[#27272a] rounded"
              title="Minimize"
            >
              <IconMinus size={12} />
            </button>
            <button
              onClick={() => handleWindowAction('maximize')}
              className="p-1 text-[#71717a] hover:text-[#f4f4f5] hover:bg-[#27272a] rounded"
              title="Maximize"
            >
              <IconSquare size={12} />
            </button>
            <button
              onClick={() => handleWindowAction('close')}
              className="p-1 text-[#71717a] hover:text-[#f43f5e] hover:bg-[#27272a] rounded"
              title="Close"
            >
              <IconX size={12} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
