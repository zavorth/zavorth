import React, { useState } from 'react';
import { StatusPill } from '../../atoms/StatusPill';
import { TactileButton } from '../../atoms/TactileButton';
import {
  IconBooks,
  IconSearch,
  IconBookmark,
  IconDatabase,
  IconPlus,
} from '@tabler/icons-react';

export const CodexSector: React.FC = () => {
  const [activeScope, setActiveScope] = useState<'workspace' | 'global' | 'ephemeral'>('workspace');
  const [searchQuery, setSearchQuery] = useState('');

  const mockAnchors = [
    {
      id: 'anc-1',
      title: 'Architectural Invariant — Agnosticism',
      scope: 'workspace',
      confidence: 0.98,
      source: 'docs/architecture/AGENTS.md',
      snippet: 'Core business logic and agent runtimes must never be tightly coupled to a single proprietary vendor.',
    },
    {
      id: 'anc-2',
      title: 'Theme & Typography Configuration',
      scope: 'workspace',
      confidence: 0.94,
      source: 'src/presentation/tokens/theme.ts',
      snippet: 'Inter for reading, Geist Mono for metric telemetries. Strict dark glassmorphism surfaces.',
    },
    {
      id: 'anc-3',
      title: 'Universal Governance Score Threshold',
      scope: 'global',
      confidence: 0.99,
      source: 'config/governance-policy.json',
      snippet: 'Actions requiring file deletion or elevated permissions must trigger an explicit ApprovalRequest.',
    },
  ];

  const filteredAnchors = mockAnchors.filter(
    (a) =>
      a.scope === activeScope &&
      (a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.snippet.toLowerCase().includes(searchQuery.toLowerCase())),
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto p-6 space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
        <div>
          <h2 className="text-base font-semibold text-white tracking-tight">Codex — Memory & Epistemic Vault</h2>
          <p className="text-xs text-slate-400 mt-0.5">Anchored facts, long-term memory planes, and contextual grounding.</p>
        </div>
        <TactileButton variant="primary" size="sm" icon={<IconPlus size={14} />}>
          Anchor Knowledge
        </TactileButton>
      </div>

      {/* Scope Filter Tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs">
          {(['workspace', 'global', 'ephemeral'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setActiveScope(s)}
              className={`px-3 py-1 rounded-md capitalize font-medium transition-all cursor-pointer ${
                activeScope === s ? 'bg-white/10 text-white shadow-xs font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="relative">
          <IconSearch size={14} className="absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search anchored facts..."
            className="h-8 pl-8 pr-3 rounded-lg border border-white/[0.08] bg-black/40 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none w-60"
          />
        </div>
      </div>

      {/* Anchors Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredAnchors.map((anchor) => (
          <div key={anchor.id} className="glass-panel rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <StatusPill label={`${Math.round(anchor.confidence * 100)}% match`} tone="emerald" dot={false} />
                <IconBookmark size={16} className="text-slate-500" />
              </div>
              <h3 className="text-xs font-semibold text-white tracking-tight">{anchor.title}</h3>
              <p className="text-xs text-slate-400 mt-2 line-clamp-3 leading-relaxed">{anchor.snippet}</p>
            </div>
            <div className="mt-4 pt-2 border-t border-white/[0.04] text-[10px] font-mono text-slate-500 truncate">
              {anchor.source}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
