import React, { useState } from 'react';
import { IconPlug, IconSettings, IconPlus } from '@tabler/icons-react';

export interface ConnectorItem {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'needs-auth' | 'connecting' | 'failed' | 'disabled';
  readonly toolsCount?: number;
  readonly detail?: string;
  readonly enabledInSession: boolean;
}

export interface ConnectorsPopoverProps {
  readonly onClose: () => void;
  readonly onOpenSettings?: () => void;
}

export const INITIAL_CONNECTORS: ConnectorItem[] = [
  {
    id: 'github',
    name: 'GitHub MCP',
    status: 'connected',
    toolsCount: 48,
    enabledInSession: true,
  },
  {
    id: 'chrome-bridge',
    name: 'Chrome DevTools Bridge',
    status: 'connected',
    toolsCount: 9,
    enabledInSession: true,
  },
  {
    id: 'postgres',
    name: 'PostgreSQL MCP',
    status: 'connected',
    toolsCount: 12,
    enabledInSession: true,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    status: 'needs-auth',
    detail: 'Needs sign-in · OAuth',
    enabledInSession: false,
  },
  {
    id: 'filesystem',
    name: 'Host Filesystem (fs-safe)',
    status: 'connected',
    toolsCount: 14,
    enabledInSession: true,
  },
];

export const ConnectorsPopover: React.FC<ConnectorsPopoverProps> = ({ onClose, onOpenSettings }) => {
  const [connectors, setConnectors] = useState<ConnectorItem[]>(INITIAL_CONNECTORS);

  const toggleConnector = (id: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabledInSession: !c.enabledInSession } : c))
    );
  };

  const getStatusPresentation = (c: ConnectorItem) => {
    if (!c.enabledInSession) {
      return {
        dotClass: 'bg-[#52525b]',
        text: 'Off in this session',
      };
    }
    if (c.status === 'connected') {
      return {
        dotClass: 'bg-[#34d399] shadow-[0_0_6px_rgba(52,211,153,0.4)]',
        text: `Connected · ${c.toolsCount ?? 0} tools`,
      };
    }
    if (c.status === 'needs-auth') {
      return {
        dotClass: 'bg-[#fbbf24] shadow-[0_0_6px_rgba(251,191,36,0.35)]',
        text: c.detail ?? 'Needs sign-in',
      };
    }
    if (c.status === 'connecting') {
      return {
        dotClass: 'bg-[#60a5fa]',
        text: 'Connecting…',
      };
    }
    return {
      dotClass: 'bg-[#f87171]',
      text: 'Not connected',
    };
  };

  return (
    <div
      role="dialog"
      aria-label="Connectors in session"
      className="absolute bottom-full left-0 mb-2 w-[310px] bg-[#17161f] border border-[#272635] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-[#22212d]">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#71717a] uppercase tracking-wider">
          <IconPlug size={12} className="text-[#a1a1aa]" />
          <span>Connectors</span>
        </div>
        <span className="text-[10px] text-[#71717a] font-mono">
          {connectors.filter((c) => c.enabledInSession).length}/{connectors.length} active
        </span>
      </div>

      {/* List */}
      <div className="flex flex-col gap-0.5 pt-1 max-h-[260px] overflow-y-auto custom-scrollbar">
        {connectors.map((c) => {
          const status = getStatusPresentation(c);

          return (
            <div
              key={c.id}
              className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1c1b24] transition-colors"
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-[12.5px] text-[#f4f4f5] tracking-tight truncate">
                  {c.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
                  <span className="text-[10.5px] text-[#71717a] truncate font-normal">
                    {status.text}
                  </span>
                </div>
              </div>

              {/* Mac / iOS Style Minimal Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={c.enabledInSession}
                onClick={() => toggleConnector(c.id)}
                className={`w-8 h-4.5 rounded-full transition-colors duration-150 relative cursor-pointer shrink-0 border ${
                  c.enabledInSession
                    ? 'bg-[#388bfd] border-[#388bfd]'
                    : 'bg-[#22212d] border-[#333242]'
                }`}
                title={`Toggle ${c.name} for this session`}
              >
                <div
                  className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 absolute top-[1px] ${
                    c.enabledInSession ? 'translate-x-[15px]' : 'translate-x-[1px]'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="border-t border-[#22212d] pt-1.5 px-2 pb-0.5 mt-0.5 flex items-center justify-between text-[11px] text-[#71717a]">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings?.();
          }}
          className="flex items-center gap-1 text-[#8c8998] hover:text-[#f4f4f5] transition-colors cursor-pointer"
        >
          <IconSettings size={11} />
          <span>Manage in Settings…</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-0.5 text-[#388bfd] hover:text-[#58a6ff] transition-colors cursor-pointer font-medium"
        >
          <IconPlus size={11} />
          <span>Add MCP</span>
        </button>
      </div>
    </div>
  );
};
