import React, { useState, useEffect, useMemo, useRef } from 'react';
import { SectorId } from './SectorDock';
import {
  IconSearch,
  IconDashboard,
  IconTerminal2,
  IconLayoutBoard,
  IconShieldCheck,
  IconBooks,
  IconCpu,
  IconServer2,
  IconPlus,
  IconRefresh,
  IconArrowRight,
} from '@tabler/icons-react';

export interface CommandPaletteModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSelectSector: (sector: SectorId) => void;
  readonly onNewSession: () => void;
  readonly onRefreshTelemetry: () => void;
}

interface PaletteItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly category: 'Navigation' | 'Actions' | 'Missions';
  readonly icon: React.ReactNode;
  readonly action: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onSelectSector,
  onNewSession,
  onRefreshTelemetry,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items: PaletteItem[] = useMemo(
    () => [
      {
        id: 'nav-dashboards',
        title: 'Open Fleet Dashboards',
        subtitle: 'View active sessions gallery and fleet overview',
        category: 'Navigation',
        icon: <IconDashboard size={16} className="text-emerald-400" />,
        action: () => {
          onSelectSector('dashboards');
          onClose();
        },
      },
      {
        id: 'nav-console',
        title: 'Open Live Execution Console',
        subtitle: 'Interact with active agent runtime and PTY terminal stream',
        category: 'Navigation',
        icon: <IconTerminal2 size={16} className="text-emerald-400" />,
        action: () => {
          onSelectSector('inbox');
          onClose();
        },
      },
      {
        id: 'nav-workboard',
        title: 'Open Prism Canvas & Workboard',
        subtitle: 'Inspect architecture topology, Mermaid spec, and PrismUI sandbox',
        category: 'Navigation',
        icon: <IconLayoutBoard size={16} className="text-emerald-400" />,
        action: () => {
          onSelectSector('workboard');
          onClose();
        },
      },
      {
        id: 'nav-governance',
        title: 'Open Trust Loop & Approvals',
        subtitle: 'Review pending security hunks and code diff authorizations',
        category: 'Navigation',
        icon: <IconShieldCheck size={16} className="text-amber-400" />,
        action: () => {
          onSelectSector('governance');
          onClose();
        },
      },
      {
        id: 'nav-codex',
        title: 'Open Codex Vault',
        subtitle: 'Explore epistemic memory anchors and persistent knowledge',
        category: 'Navigation',
        icon: <IconBooks size={16} className="text-blue-400" />,
        action: () => {
          onSelectSector('codex');
          onClose();
        },
      },
      {
        id: 'nav-fabric',
        title: 'Open Model Fabric',
        subtitle: 'Manage multi-provider LLM matrix and routing failovers',
        category: 'Navigation',
        icon: <IconCpu size={16} className="text-purple-400" />,
        action: () => {
          onSelectSector('fabric');
          onClose();
        },
      },
      {
        id: 'nav-operations',
        title: 'Open Operations & Telemetry',
        subtitle: 'Monitor node health, event loop latency, and runtime logs',
        category: 'Navigation',
        icon: <IconServer2 size={16} className="text-cyan-400" />,
        action: () => {
          onSelectSector('operations');
          onClose();
        },
      },
      {
        id: 'act-new-session',
        title: 'Create New Autonomous Mission',
        subtitle: 'Initialize fresh governed execution session in workspace',
        category: 'Actions',
        icon: <IconPlus size={16} className="text-emerald-400" />,
        action: () => {
          onNewSession();
          onSelectSector('inbox');
          onClose();
        },
      },
      {
        id: 'act-refresh-telemetry',
        title: 'Refresh Node Telemetry',
        subtitle: 'Query engine latency, memory allocation, and token accounting',
        category: 'Actions',
        icon: <IconRefresh size={16} className="text-emerald-400" />,
        action: () => {
          onRefreshTelemetry();
          onClose();
        },
      },
    ],
    [onClose, onSelectSector, onNewSession, onRefreshTelemetry],
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % (filteredItems.length || 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % (filteredItems.length || 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = filteredItems[selectedIndex];
        if (selected) {
          selected.action();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, filteredItems, selectedIndex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-2xl rounded-2xl border border-white/[0.12] bg-[#0b0e14] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="h-14 px-4 border-b border-white/[0.08] flex items-center gap-3 shrink-0">
          <IconSearch size={18} className="text-emerald-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, sector, or mission name..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 outline-none font-sans"
          />
          <kbd className="px-2 py-0.5 rounded text-[10px] font-mono text-slate-400 bg-white/[0.05] border border-white/[0.08]">
            ESC to close
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No matching commands or sectors found for &quot;{query}&quot;.
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const isSelected = index === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-white shadow-xs'
                      : 'hover:bg-white/[0.03] text-slate-300 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-lg border shrink-0 ${
                        isSelected
                          ? 'bg-emerald-500/20 border-emerald-500/40'
                          : 'bg-white/[0.03] border-white/[0.06]'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white tracking-tight truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                      {item.category}
                    </span>
                    {isSelected && <IconArrowRight size={14} className="text-emerald-400" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Bar */}
        <div className="px-4 py-2 border-t border-white/[0.06] bg-black/40 flex items-center justify-between text-[11px] font-mono text-slate-500">
          <div className="flex items-center gap-3">
            <span>↑↓ to navigate</span>
            <span>↵ to select</span>
          </div>
          <span>Zavorth Cockpit Sovereign Dispatch</span>
        </div>
      </div>
    </div>
  );
};
