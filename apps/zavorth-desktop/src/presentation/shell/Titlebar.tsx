import React from 'react';
import { IconMinus, IconSquare, IconX } from '@tabler/icons-react';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts';

export const Titlebar: React.FC = () => {
  const handleWindowAction = (action: 'minimize' | 'maximize' | 'close') => {
    void desktopBridge.sendIpc(IPC_CHANNELS.WINDOW_CONTROL, { action });
  };

  return (
    <header className="h-7 w-full bg-zv-canvas border-b border-zv-line flex items-center justify-between px-3 select-none drag-region">
      {/* Left: Window Title */}
      <div className="flex items-center gap-2 text-[11.5px] text-zv-muted font-medium no-drag">
        <span>Zavorth Workspace</span>
      </div>

      {/* Right: Window Controls if on Electron */}
      {desktopBridge.isElectron && (
        <div className="flex items-center gap-1 no-drag">
          <button
            onClick={() => handleWindowAction('minimize')}
            className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded"
            title="Minimize"
          >
            <IconMinus size={11} />
          </button>
          <button
            onClick={() => handleWindowAction('maximize')}
            className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded"
            title="Maximize"
          >
            <IconSquare size={11} />
          </button>
          <button
            onClick={() => handleWindowAction('close')}
            className="p-1 text-zv-muted hover:text-zv-danger hover:bg-zv-hover rounded"
            title="Close"
          >
            <IconX size={11} />
          </button>
        </div>
      )}
    </header>
  );
};
