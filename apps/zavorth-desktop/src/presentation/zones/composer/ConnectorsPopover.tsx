import React, { useState } from 'react';
import { IconPlug, IconCheck, IconSettings, IconX } from '@tabler/icons-react';

export interface ConnectorsPopoverProps {
  readonly onClose: () => void;
}

interface ConnectorItem {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'needs-auth' | 'connecting' | 'disabled';
  readonly toolCount: number;
  readonly enabledInSession: boolean;
}

export const ConnectorsPopover: React.FC<ConnectorsPopoverProps> = ({ onClose }) => {
  const [connectors, setConnectors] = useState<ConnectorItem[]>([
    {
      id: 'github',
      name: 'GitHub MCP',
      status: 'connected',
      toolCount: 49,
      enabledInSession: true,
    },
    {
      id: 'chrome-bridge',
      name: 'Chrome Bridge',
      status: 'connected',
      toolCount: 9,
      enabledInSession: true,
    },
    {
      id: 'postgres',
      name: 'PostgreSQL MCP',
      status: 'connected',
      toolCount: 12,
      enabledInSession: true,
    },
    {
      id: 'cloudflare',
      name: 'Cloudflare',
      status: 'needs-auth',
      toolCount: 0,
      enabledInSession: false,
    },
  ]);

  const toggleConnector = (id: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabledInSession: !c.enabledInSession } : c))
    );
  };

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[290px] bg-[#1a1921] border border-[#2c2b38] rounded-xl shadow-2xl p-2 z-50 flex flex-col gap-1.5 text-[12px] text-[#ededef] select-none animate-in fade-in zoom-in-95 duration-100">
      <div className="flex items-center justify-between px-1.5 pt-0.5 pb-1 border-b border-[#252430]">
        <div className="flex items-center gap-1.5 font-semibold text-[11px] text-[#8e8b9d] uppercase tracking-wider">
          <IconPlug size={13} className="text-[#388bfd]" />
          <span>Connectors in Session</span>
        </div>
        <button
          onClick={onClose}
          className="text-[#6c6978] hover:text-white p-0.5 rounded transition-colors"
          title="Close"
        >
          <IconX size={12} />
        </button>
      </div>

      <div className="flex flex-col gap-1">
        {connectors.map((c) => {
          return (
            <div
              key={c.id}
              className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#201f2a] transition-colors"
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-[12px] truncate">{c.name}</span>
                <span className="text-[10px] text-[#6c6978]">
                  {c.status === 'connected'
                    ? `Connected · ${c.toolCount} tools`
                    : 'Needs sign-in · OAuth'}
                </span>
              </div>

              <button
                onClick={() => toggleConnector(c.id)}
                className={`w-7 h-4 rounded-full transition-colors relative p-0.5 cursor-pointer shrink-0 ${
                  c.enabledInSession ? 'bg-[#388bfd]' : 'bg-[#2a2935]'
                }`}
                title={`Toggle ${c.name} in session`}
              >
                <div
                  className={`w-3 h-3 rounded-full bg-white transition-transform ${
                    c.enabledInSession ? 'translate-x-3' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      <div className="pt-1 border-t border-[#252430] flex items-center justify-between px-1 text-[11px] text-[#6c6978]">
        <button
          onClick={onClose}
          className="flex items-center gap-1 hover:text-[#ededef] transition-colors"
        >
          <IconSettings size={12} />
          <span>Manage connectors…</span>
        </button>
        <span className="text-[10px] text-[#4d4a5c]">4 installed</span>
      </div>
    </div>
  );
};
