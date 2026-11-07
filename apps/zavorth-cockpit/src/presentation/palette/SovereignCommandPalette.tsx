import React, { useState, useEffect, useRef } from 'react';
import {
  IconSearch,
  IconMessageDots,
  IconLayoutGrid,
  IconUsersGroup,
  IconShieldCheck,
  IconPlus,
  IconTerminal2,
  IconBrain,
  IconCpu,
} from '@tabler/icons-react';
import type { CockpitHubId, NavigationRailView } from '../../application/state/useCockpitNavigationStore';

interface SovereignCommandPaletteProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSelectView: (view: NavigationRailView) => void;
  readonly onSelectHub: (hubId: CockpitHubId) => void;
  readonly onNewMission: () => void;
}

interface PaletteCommand {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly icon: React.ReactNode;
  readonly onSelect: () => void;
}

export const SovereignCommandPalette: React.FC<SovereignCommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectView,
  onSelectHub,
  onNewMission,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const commands: readonly PaletteCommand[] = [
    {
      id: 'cmd_new_mission',
      title: 'Start New Sovereign Mission',
      category: 'Actions',
      icon: <IconPlus size={16} className="text-emerald-400" />,
      onSelect: () => {
        onNewMission();
        onSelectView('chat');
        onClose();
      },
    },
    {
      id: 'cmd_view_chat',
      title: 'Switch to Mission Turn Stream',
      category: 'Navigation',
      icon: <IconMessageDots size={16} className="text-blue-400" />,
      onSelect: () => {
        onSelectView('chat');
        onClose();
      },
    },
    {
      id: 'cmd_hub_dashboards',
      title: 'Open Operational Dashboards',
      category: 'Hubs',
      icon: <IconLayoutGrid size={16} className="text-emerald-400" />,
      onSelect: () => {
        onSelectHub('dashboards');
        onClose();
      },
    },
    {
      id: 'cmd_hub_workboard',
      title: 'Open Task Orchestration Workboard',
      category: 'Hubs',
      icon: <IconLayoutGrid size={16} className="text-cyan-400" />,
      onSelect: () => {
        onSelectHub('workboard');
        onClose();
      },
    },
    {
      id: 'cmd_hub_fleet',
      title: 'Open Agent Swarm Fleet',
      category: 'Hubs',
      icon: <IconUsersGroup size={16} className="text-amber-400" />,
      onSelect: () => {
        onSelectHub('fleet');
        onClose();
      },
    },
    {
      id: 'cmd_hub_terminal',
      title: 'Open Kernel Terminal Stream',
      category: 'Hubs',
      icon: <IconTerminal2 size={16} className="text-slate-400" />,
      onSelect: () => {
        onSelectHub('terminal');
        onClose();
      },
    },
    {
      id: 'cmd_hub_codex',
      title: 'Open Epistemic Codex Knowledge Vault',
      category: 'Hubs',
      icon: <IconBrain size={16} className="text-purple-400" />,
      onSelect: () => {
        onSelectHub('codex');
        onClose();
      },
    },
    {
      id: 'cmd_hub_mesh',
      title: 'Configure Cognitive Model Mesh',
      category: 'Hubs',
      icon: <IconCpu size={16} className="text-pink-400" />,
      onSelect: () => {
        onSelectHub('mesh');
        onClose();
      },
    },
    {
      id: 'cmd_hub_governance',
      title: 'Open Trust Loop Approvals',
      category: 'Governance',
      icon: <IconShieldCheck size={16} className="text-emerald-400" />,
      onSelect: () => {
        onSelectHub('governance');
        onClose();
      },
    },
  ];

  const filtered = commands.filter((cmd) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return cmd.title.toLowerCase().includes(q) || cmd.category.toLowerCase().includes(q);
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[selectedIndex]) {
        filtered[selectedIndex].onSelect();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-start justify-center pt-24 p-4 animate-in fade-in duration-100"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#0c1017] border border-white/10 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-white/6">
          <IconSearch size={18} className="text-slate-400 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <kbd className="px-2 py-0.5 text-[10px] font-mono bg-white/6 text-slate-400 rounded border border-white/8">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5 custom-scrollbar">
          {filtered.map((cmd, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <div
                key={cmd.id}
                onClick={cmd.onSelect}
                role="button"
                tabIndex={0}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-emerald-500/15 text-emerald-300 font-medium border border-emerald-500/30'
                    : 'text-slate-300 hover:bg-white/4'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="shrink-0">{cmd.icon}</span>
                  <span>{cmd.title}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">{cmd.category}</span>
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-500">
              No commands found matching "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
