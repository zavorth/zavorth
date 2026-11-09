import React, { useState } from 'react';
import { IconX } from '@tabler/icons-react';

export interface ConnectorsPopoverProps {
  readonly onClose: () => void;
}

interface ConnectorItem {
  readonly id: string;
  readonly name: string;
  readonly isConnected: boolean;
  readonly enabledInSession: boolean;
}

export const ConnectorsPopover: React.FC<ConnectorsPopoverProps> = ({ onClose }) => {
  const [connectors, setConnectors] = useState<ConnectorItem[]>([
    { id: 'github', name: 'GitHub MCP', isConnected: true, enabledInSession: true },
    { id: 'chrome', name: 'Chrome Bridge', isConnected: true, enabledInSession: true },
    { id: 'postgres', name: 'PostgreSQL', isConnected: true, enabledInSession: true },
    { id: 'cloudflare', name: 'Cloudflare', isConnected: false, enabledInSession: false },
  ]);

  const toggleConnector = (id: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabledInSession: !c.enabledInSession } : c))
    );
  };

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[230px] bg-[#1a1921] border border-[#2c2a38] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[12.5px] select-none animate-in fade-in zoom-in-95 duration-100">
      <div className="flex items-center justify-between px-2 pt-1 pb-0.5">
        <span className="text-[10px] font-semibold text-[#656372] uppercase tracking-wider">
          Connectors
        </span>
        <button
          onClick={onClose}
          className="text-[#555260] hover:text-[#ededef] p-0.5 rounded transition-colors"
          title="Close"
        >
          <IconX size={11} />
        </button>
      </div>

      <div className="flex flex-col gap-0.5">
        {connectors.map((c) => (
          <div
            key={c.id}
            className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[#201f29] transition-colors"
          >
            <div className="flex items-center gap-2 truncate pr-2">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  c.isConnected ? 'bg-[#4ade80]' : 'bg-[#6c6978]'
                }`}
              />
              <span className="truncate text-[12px] text-[#ededef]">{c.name}</span>
            </div>

            <button
              onClick={() => toggleConnector(c.id)}
              className={`w-7 h-4 rounded-full transition-colors relative p-0.5 cursor-pointer shrink-0 ${
                c.enabledInSession ? 'bg-[#388bfd]' : 'bg-[#282733]'
              }`}
              title={`Toggle ${c.name}`}
            >
              <div
                className={`w-3 h-3 rounded-full bg-white transition-transform ${
                  c.enabledInSession ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <div className="border-t border-[#262432] pt-1 px-2 pb-0.5 mt-0.5">
        <button
          onClick={onClose}
          className="text-[11px] text-[#787585] hover:text-[#ededef] transition-colors cursor-pointer"
        >
          Manage connectors…
        </button>
      </div>
    </div>
  );
};
