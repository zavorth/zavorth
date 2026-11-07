import React, { useState } from 'react';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconBooks,
  IconSearch,
  IconBookmark,
  IconDatabase,
  IconPlus,
  IconFileCode,
  IconCheck,
  IconTag,
  IconSparkles,
  IconShield,
} from '@tabler/icons-react';

interface EpistemicAnchor {
  readonly id: string;
  readonly title: string;
  readonly scope: 'workspace' | 'global' | 'ephemeral';
  readonly confidence: number;
  readonly source: string;
  readonly tags: string[];
  readonly content: string;
}

export const CodexSector: React.FC = () => {
  const [activeScope, setActiveScope] = useState<'workspace' | 'global' | 'ephemeral'>('workspace');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAnchorId, setSelectedAnchorId] = useState<string>('anc-1');

  const anchors: EpistemicAnchor[] = [
    {
      id: 'anc-1',
      title: 'Architectural Invariant — Zero Vendor Lock-in (AGENTS.md)',
      scope: 'workspace',
      confidence: 0.99,
      source: 'docs/architecture/AGENTS.md',
      tags: ['#architecture', '#solid', '#agnosticism'],
      content: `# Universal Invariant: Inversion of Control & Zero Vendor Lock-in

Core business logic, agent runtimes, and planning layers must never be tightly coupled to a single proprietary vendor or LLM provider (e.g., OpenAI, Anthropic, Gemini, Ollama).

## Rules & Directives
1. All model integrations must implement pluggable port interfaces (\`IGatewayTransportPort\`, \`IProviderPort\`).
2. Public API contracts and domain aggregates cannot expose vendor-specific request or response schemas.
3. Offline and local execution capabilities (e.g. local models, SQLite, embedded vectors) must remain first-class citizens.`,
    },
    {
      id: 'anc-2',
      title: 'Universal Governance Score Threshold & DLP Directive',
      scope: 'global',
      confidence: 0.98,
      source: 'config/governance-policy.json',
      tags: ['#security', '#dlp', '#trust-loop'],
      content: `# Global Governance Policy: Strict Boundary & Data Loss Prevention

Recursive batch deletions and untracked file overwrites are strictly prohibited.

## Policy Directives
- **Zero-Drop Invariant**: Any mutation targeting multiple workspace paths requires explicit operator authorization via \`ApprovalRequest\`.
- **Cryptographic Audit Trail**: Each granted decision receives an atomic SHA-256 signature persisting provenance.
- **Pre-Execution Gate**: AST diff hunks must be evaluated prior to filesystem commit.`,
    },
    {
      id: 'anc-3',
      title: 'PrismUI Morphic Sandboxed Macro-Templates (ADR-009)',
      scope: 'workspace',
      confidence: 0.96,
      source: 'docs/adr/ADR-009-PrismUI-Morphic-Templates.md',
      tags: ['#prism-ui', '#widgets', '#adr'],
      content: `# ADR-009: Sovereign Morphic Macro-Templates for Generative UI

PrismUI replaces raw code generation with standardized declarative macro-templates, reducing prompt token burn by 60-70%.

## Standard Macro-Templates
- \`metric-card\`: Minimal high-density KPI indicator.
- \`chart-view\`: Pure SVG/CSS responsive trend sparkline.
- \`interactive-action-dispatch\`: Sandboxed button dispatching \`zavorth:prism:intent\` to the agent harness.`,
    },
    {
      id: 'anc-4',
      title: 'Typography & Design System Tokens',
      scope: 'workspace',
      confidence: 0.94,
      source: 'src/presentation/styles/cockpit-theme.css',
      tags: ['#design-system', '#css-tokens', '#glassmorphism'],
      content: `# Cockpit Sovereign Design System Tokens

Strict dark glassmorphism palette using Inter for conversational prose and Geist Mono for precision metrics.

## Theme Tokens
- Surface Background: \`#07090e\`
- Panel Glass: \`rgba(15, 23, 42, 0.65)\`
- Primary Accent: \`#10b981\` (Zavorth Emerald)
- Invariant Font: Geist Mono for addresses, telemetry, and code tokens.`,
    },
  ];

  const filteredAnchors = anchors.filter(
    (a) =>
      (activeScope === 'workspace' || a.scope === activeScope) &&
      (a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase())) ||
        a.content.toLowerCase().includes(searchQuery.toLowerCase())),
  );

  const activeAnchor =
    anchors.find((a) => a.id === selectedAnchorId) || filteredAnchors[0] || anchors[0];

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden bg-[#07090e]">
      {/* Left Column: Scope Tabs & Knowledge Anchors List */}
      <div className="w-full lg:w-96 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#090b10] flex flex-col shrink-0 select-none">
        {/* Top Header */}
        <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase font-mono font-bold text-slate-400 tracking-wider">
              Codex Vault
            </div>
            <div className="text-sm font-bold text-white tracking-tight mt-0.5">
              Epistemic Memory Index
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-blue-500/10 text-blue-300 border border-blue-500/20">
            {anchors.length} Anchors
          </span>
        </div>

        {/* Scope Filter Tabs */}
        <div className="p-3 border-b border-white/[0.06] space-y-2.5">
          <div className="flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs">
            {(['workspace', 'global', 'ephemeral'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setActiveScope(s)}
                className={`flex-1 py-1 rounded-md capitalize font-medium transition-all cursor-pointer text-center text-[11px] ${
                  activeScope === s
                    ? 'bg-white/10 text-white font-bold shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="relative">
            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search anchors or #tags..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white/[0.03] border border-white/[0.06] text-white placeholder-slate-500 outline-none focus:border-blue-500/40"
            />
          </div>
        </div>

        {/* Anchors List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {filteredAnchors.map((anchor) => {
            const isSelected = activeAnchor.id === anchor.id;
            return (
              <button
                key={anchor.id}
                type="button"
                onClick={() => setSelectedAnchorId(anchor.id)}
                className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-blue-500/10 border-blue-500/30 text-white shadow-xs'
                    : 'bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25 uppercase font-bold">
                    {anchor.scope}
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono">
                    {Math.round(anchor.confidence * 100)}% match
                  </span>
                </div>
                <div className="text-xs font-semibold tracking-tight text-white line-clamp-1">
                  {anchor.title}
                </div>
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  {anchor.tags.map((t) => (
                    <span
                      key={t}
                      className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/[0.04] text-slate-400"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Column: Markdown / Invariant Doc Previewer */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#07090e]">
        {/* Document Header */}
        <div className="p-4 border-b border-white/[0.08] bg-[#090b10] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 shrink-0">
              <IconBooks size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white tracking-tight truncate">
                {activeAnchor.title}
              </h3>
              <div className="flex items-center gap-2 text-xs text-slate-400 font-mono mt-0.5">
                <IconFileCode size={13} className="text-blue-400" />
                <span className="truncate">{activeAnchor.source}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
              <IconCheck size={12} />
              Grounded Invariant
            </span>
          </div>
        </div>

        {/* Document Body Viewport */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="max-w-4xl mx-auto glass-panel p-6 rounded-2xl border border-white/[0.08] shadow-lg">
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-300">
              {activeAnchor.content}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
