import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconPlus,
  IconCpu,
  IconShieldCheck,
  IconTerminal2,
  IconArrowUpRight,
  IconFlame,
} from '@tabler/icons-react';
import {
  SessionTelemetryHovercard,
  SessionTelemetryHovercardData,
} from '../../molecules/SessionTelemetryHovercard';

export interface DashboardSessionItem {
  id: string;
  name: string;
  agent: string;
  status: 'running' | 'governed' | 'completed' | 'awaiting_approval';
  updatedAt: string;
  tokens: string;
  toolsUsed: number;
  snippet: string;
  previewOutput: string[];
}

export interface DashboardsSectorProps {
  readonly onOpenSession: (sessionId: string) => void;
  readonly onNewSession: () => void;
}

export const DashboardsSector: React.FC<DashboardsSectorProps> = ({
  onOpenSession,
  onNewSession,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'governed' | 'completed'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [hoveredCard, setHoveredCard] = useState<{
    data: SessionTelemetryHovercardData;
    position: { x: number; y: number };
  } | null>(null);

  const initialSessions: DashboardSessionItem[] = useMemo(
    () => [
      {
        id: 'sess_governed_audit',
        name: 'Workspace Security Audit & AST Diff Hunks',
        agent: 'Security Sentinel',
        status: 'running',
        updatedAt: '2m ago',
        tokens: '18.4k',
        toolsUsed: 7,
        snippet: 'Inspecting atomic boundary invariants across domain aggregates and preventing dead code regressions.',
        previewOutput: [
          '> checking repository integrity...',
          '✔ git status clean on checkpoint/env-boundary-repair',
          '✔ zero any violations detected in tsconfig.json',
          '⚡ running automated verification gate...',
        ],
      },
      {
        id: 'sess_refactor_ddd',
        name: 'Autonomous Cockpit DDD Layering Overhaul',
        agent: 'Codebase Architect',
        status: 'governed',
        updatedAt: '14m ago',
        tokens: '32.1k',
        toolsUsed: 12,
        snippet: 'Deep architectural restructuring to Zavorth Cockpit domain aggregates and Clean Architecture.',
        previewOutput: [
          '> domain: session aggregate created',
          '> presentation: glassmorphic design tokens loaded',
          '> build: vite compiled bundle in 474ms',
        ],
      },
      {
        id: 'sess_codex_sync',
        name: 'Codex Knowledge Anchors & Epistemic Scopes',
        agent: 'Knowledge Custodian',
        status: 'completed',
        updatedAt: '1h ago',
        tokens: '9.8k',
        toolsUsed: 4,
        snippet: 'Indexed 14 markdown files and architecture decision records into local memory anchors.',
        previewOutput: [
          '> sync: AGENTS.md verified (strict rules loaded)',
          '> sync: clean-code principles applied',
          '✔ memory anchors persistently saved to storage',
        ],
      },
      {
        id: 'sess_telemetry_stream',
        name: 'Node Telemetry & Event Loop Delay Monitor',
        agent: 'Runtime Engineer',
        status: 'running',
        updatedAt: '3m ago',
        tokens: '14.2k',
        toolsUsed: 5,
        snippet: 'Real-time heartbeat ping and heap allocation telemetry streaming at 500ms sampling intervals.',
        previewOutput: [
          '> node: v24.18.0 heap used 48.2 MB / 82.0 MB',
          '> gateway: websocket stream active',
          '⚡ latency: 18ms roundtrip',
        ],
      },
      {
        id: 'sess_multimodal_synthesis',
        name: 'Multi-Model Provider Latency & Fallback Matrix',
        agent: 'Zavorth Core',
        status: 'governed',
        updatedAt: '3h ago',
        tokens: '24.5k',
        toolsUsed: 9,
        snippet: 'Evaluating Claude 3.7 Sonnet, Gemini 2.5 Pro, and GPT-4o response characteristics under governed mode.',
        previewOutput: [
          '> pinging provider endpoints...',
          '✔ anthropic: claude-3-7-sonnet healthy',
          '✔ google: gemini-2.5-pro healthy',
        ],
      },
      {
        id: 'sess_audio_player_sync',
        name: 'Studio Deck Audio Waveform Synthesis & Playback',
        agent: 'Media Engineer',
        status: 'completed',
        updatedAt: '5h ago',
        tokens: '8.1k',
        toolsUsed: 3,
        snippet: 'Native audio studio deck overhaul with dynamic spatial stereo AAC and lossless 48kHz frequency rendering.',
        previewOutput: [
          '> synthesizing audio spectrum visualization...',
          '✔ playback loop synchronized with UI tokens',
          '✔ zero frame drops detected',
        ],
      },
    ],
    []
  );

  const filteredSessions = useMemo(() => {
    return initialSessions
      .filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.agent.toLowerCase().includes(q) ||
          s.snippet.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return 0;
      });
  }, [initialSessions, searchQuery, statusFilter, sortBy]);

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 relative">
      {/* Top Banner & Stats Overview */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white tracking-tight">Autonomous Fleet Hub</h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
              Live Fleet
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 max-w-xl">
            Real-time session gallery, active agent telemetry, and governed execution environments.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewSession}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs transition-all shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer self-start md:self-auto"
        >
          <IconPlus size={16} />
          <span>New Mission</span>
        </button>
      </div>

      {/* Metric Vitals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-panel p-3.5 rounded-xl border border-white/[0.08]">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider">Active Fleet</span>
            <IconTerminal2 size={15} className="text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">6</span>
            <span className="text-[11px] text-emerald-400 font-mono">2 streaming</span>
          </div>
        </div>

        <div className="glass-panel p-3.5 rounded-xl border border-white/[0.08]">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider">Trust Loop</span>
            <IconShieldCheck size={15} className="text-blue-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">100%</span>
            <span className="text-[11px] text-blue-400 font-mono">Governed</span>
          </div>
        </div>

        <div className="glass-panel p-3.5 rounded-xl border border-white/[0.08]">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider">Memory Codex</span>
            <IconFlame size={15} className="text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">14</span>
            <span className="text-[11px] text-amber-400 font-mono">anchors indexed</span>
          </div>
        </div>

        <div className="glass-panel p-3.5 rounded-xl border border-white/[0.08]">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider">Node Latency</span>
            <IconCpu size={15} className="text-purple-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">18ms</span>
            <span className="text-[11px] text-purple-400 font-mono">WebSocket sync</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 pb-2">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <IconSearch size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search sessions, agents, or mission tags..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#0a0d13] border border-white/[0.08] focus:border-emerald-500/50 text-xs text-white placeholder-slate-500 outline-none transition-all shadow-xs"
          />
        </div>

        {/* Filter Chips + Sort */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <div className="flex items-center p-0.5 rounded-lg bg-[#0a0d13] border border-white/[0.08] text-xs">
            {(['all', 'running', 'governed', 'completed'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setStatusFilter(filter)}
                className={`px-3 py-1 rounded-md text-[11px] font-medium capitalize transition-all cursor-pointer ${
                  statusFilter === filter
                    ? 'bg-emerald-500/20 text-emerald-300 font-semibold shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'name')}
            className="px-3 py-1.5 rounded-lg bg-[#0a0d13] border border-white/[0.08] text-xs text-slate-300 outline-none cursor-pointer"
          >
            <option value="updated" className="bg-[#0b0e14] text-white">Sort: Recent</option>
            <option value="name" className="bg-[#0b0e14] text-white">Sort: Title</option>
          </select>
        </div>
      </div>

      {/* Session Cards Gallery (3 Columns) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-12 pt-1">
        {filteredSessions.map((session) => {
          const isRunning = session.status === 'running';
          const isGoverned = session.status === 'governed';

          return (
            <article
              key={session.id}
              onClick={() => onOpenSession(session.id)}
              onMouseEnter={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setHoveredCard({
                  data: {
                    id: session.id,
                    name: session.name,
                    status: isRunning ? 'live' : isGoverned ? 'governed' : 'completed',
                    latencyMs: 18,
                    tokensPrompt: 12000,
                    tokensCompletion: 3400,
                    heapMb: 48,
                    securityScore: 100,
                    lastThought: session.snippet,
                    activeTool: 'node_runtime',
                  },
                  position: { x: Math.min(rect.left, window.innerWidth - 340), y: rect.bottom + 8 },
                });
              }}
              onMouseLeave={() => setHoveredCard(null)}
              className="group glass-panel rounded-2xl border border-white/[0.08] hover:border-emerald-500/40 transition-all duration-200 flex flex-col overflow-hidden cursor-pointer shadow-lg hover:shadow-emerald-500/5 hover:-translate-y-0.5"
            >
              {/* Card Preview Window (16:9 Terminal Screen) */}
              <div className="relative aspect-[16/9] bg-[#05070a] border-b border-white/[0.06] p-3 font-mono text-[10px] text-slate-400 overflow-hidden flex flex-col justify-between select-none">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9px] text-slate-400 pb-1 border-b border-white/[0.04]">
                    <span>TERMINAL ATTACHED</span>
                    <span className="font-mono text-emerald-400">{session.id}</span>
                  </div>
                  {session.previewOutput.map((line, idx) => (
                    <div
                      key={idx}
                      className={`truncate ${
                        line.startsWith('⚡')
                          ? 'text-emerald-300 font-semibold'
                          : line.startsWith('✔')
                          ? 'text-blue-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {line}
                    </div>
                  ))}
                </div>

                {/* Subtle Glow Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#05070a] via-transparent to-transparent pointer-events-none" />

                <div className="relative flex items-center justify-between text-[9px] text-slate-400 pt-1">
                  <span className="text-slate-400">{session.tokens} consumed</span>
                  <span className="text-slate-400">{session.toolsUsed} tools called</span>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors line-clamp-1">
                      {session.name}
                    </h3>
                    <span
                      className={`shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
                        isRunning
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                          : isGoverned
                          ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25'
                          : 'bg-white/[0.06] text-slate-400 border border-white/[0.08]'
                      }`}
                    >
                      {isRunning && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                      {isGoverned && <IconShieldCheck size={11} />}
                      <span className="capitalize">{session.status.replace('_', ' ')}</span>
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {session.snippet}
                  </p>
                </div>

                {/* Card Footer */}
                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-[10px] text-emerald-300 font-bold">
                      {session.agent.charAt(0)}
                    </div>
                    <span className="text-[11px] text-slate-300 font-medium">{session.agent}</span>
                  </div>

                  <div className="flex items-center gap-1.5 text-slate-400 group-hover:text-emerald-400 transition-colors">
                    <span className="text-[10px] font-mono">{session.updatedAt}</span>
                    <IconArrowUpRight size={14} />
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Floating Hovercard */}
      {hoveredCard && (
        <SessionTelemetryHovercard
          data={hoveredCard.data}
          position={hoveredCard.position}
          isOpen={true}
          onOpenConsole={(id) => {
            setHoveredCard(null);
            onOpenSession(id);
          }}
        />
      )}
    </div>
  );
};
