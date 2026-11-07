import React from 'react';
import {
  IconBrain,
  IconSearch,
  IconFileText,
  IconSparkles,
  IconTag,
} from '@tabler/icons-react';
import type { EpistemicCodexStore } from '@application/state/useEpistemicCodexStore';
import type { AnchorCategory } from '@domain/codex/MemoryAnchor';

interface EpistemicCodexSectorProps {
  readonly codexStore: EpistemicCodexStore;
}

const CATEGORIES: readonly { id: AnchorCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Anchors' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'domain_rule', label: 'Domain Rules' },
  { id: 'convention', label: 'Conventions' },
  { id: 'fact', label: 'Facts' },
  { id: 'preference', label: 'Preferences' },
];

export const EpistemicCodexSector: React.FC<EpistemicCodexSectorProps> = ({ codexStore }) => {
  const { corpus, anchors, selectedCategory, searchQuery, setCategory, setSearch } = codexStore;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-purple-950/30 via-[#0c1017] to-emerald-950/20 border border-purple-500/20 relative overflow-hidden">
        <div className="flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-400 text-xs font-semibold uppercase tracking-wider mb-2 w-max">
          <IconBrain size={14} />
          <span>Epistemic Knowledge Corpus</span>
        </div>
        <h1 className="text-xl font-bold text-slate-100">{corpus.title}</h1>
        <p className="text-sm text-slate-400 max-w-2xl mt-1 leading-relaxed">
          Sovereign long-term vector memory engine. Indexing architectural invariants, clean-code rules, and context anchors across all active missions.
        </p>

        <div className="flex items-center gap-6 mt-4 pt-4 border-t border-white/6 text-xs text-slate-300">
          <div>
            <span className="text-slate-500 block text-[11px]">Indexed Vectors</span>
            <span className="text-base font-bold font-mono text-purple-400">{corpus.totalVectors.toLocaleString()}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Corpus Documents</span>
            <span className="text-base font-bold font-mono text-slate-100">{corpus.documents.length}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Active Anchors</span>
            <span className="text-base font-bold font-mono text-emerald-400">{anchors.length}</span>
          </div>
        </div>
      </div>

      {/* Search & Category Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <IconSearch size={16} className="absolute left-3 top-3 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memory anchors, rules, or source files..."
            className="w-full bg-[#0c1017] border border-white/8 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500/50"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 custom-scrollbar">
          {CATEGORIES.map((cat) => {
            const isSelected = (cat.id === 'all' && !selectedCategory) || selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id === 'all' ? undefined : (cat.id as AnchorCategory))}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                  isSelected
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                    : 'bg-[#0c1017] text-slate-400 hover:text-slate-200 border border-white/6'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Anchors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {anchors.map((anchor) => (
          <div
            key={anchor.anchorId}
            className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-purple-500/30 transition-all flex flex-col justify-between space-y-3"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                  {anchor.category.replace('_', ' ')}
                </span>
                <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                  <IconSparkles size={12} />
                  {(anchor.confidenceScore * 100).toFixed(0)}% confidence
                </span>
              </div>

              <h3 className="text-sm font-bold text-slate-100 mb-1.5">{anchor.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed bg-[#07090e] p-3 rounded-xl border border-white/4">
                {anchor.snippet}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/4 text-[11px] text-slate-500 font-mono">
              <span className="flex items-center gap-1.5 truncate max-w-[240px]">
                <IconFileText size={13} className="text-slate-400 shrink-0" />
                <span className="truncate">{anchor.sourceDocument}</span>
              </span>
              <span>{anchor.embeddingDimension}d vector</span>
            </div>
          </div>
        ))}

        {anchors.length === 0 && (
          <div className="col-span-full p-8 text-center rounded-2xl bg-[#0c1017] border border-white/4 text-xs text-slate-500">
            No memory anchors found matching query.
          </div>
        )}
      </div>
    </div>
  );
};
