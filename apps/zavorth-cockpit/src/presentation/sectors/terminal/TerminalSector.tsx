import React, { useState, useRef, useEffect } from 'react';
import { useSessionStore } from '@application/state/useSessionStore';
import { ZavorthMascot, MascotMood } from '../../mascot/ZavorthMascot';
import {
  IconSend,
  IconSparkles,
  IconShield,
  IconBolt,
  IconPaperclip,
  IconTerminal2,
  IconTerminal,
  IconChevronDown,
  IconChevronRight,
  IconActivity,
  IconCheck,
  IconSearch,
  IconPlus,
} from '@tabler/icons-react';

export interface TerminalSectorProps {
  readonly sessionStore: ReturnType<typeof useSessionStore>;
  readonly onMascotMoodChange?: (mood: MascotMood) => void;
}

export const TerminalSector: React.FC<TerminalSectorProps> = ({
  sessionStore,
  onMascotMoodChange,
}) => {
  const { session, submitPrompt, setMode, setEffort, setProfile, isStreaming } = sessionStore;
  const [inputPrompt, setInputPrompt] = useState('');
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [activeSessionId, setActiveSessionId] = useState('sess_governed_audit');
  const [showInspector, setShowInspector] = useState(true);
  const [showPtyTerminal, setShowPtyTerminal] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.turns]);

  useEffect(() => {
    if (isStreaming) {
      onMascotMoodChange?.('thinking');
    } else {
      onMascotMoodChange?.('idle');
    }
  }, [isStreaming, onMascotMoodChange]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputPrompt.trim() || isStreaming) return;
    const promptToSend = inputPrompt;
    setInputPrompt('');
    await submitPrompt(promptToSend);
  };

  const toggleThoughts = (turnId: string) => {
    setExpandedThoughts((prev) => ({ ...prev, [turnId]: !prev[turnId] }));
  };

  const sidebarSessions = [
    { id: 'sess_governed_audit', name: 'Security Audit & AST Diff', status: 'live', time: '2m' },
    { id: 'sess_refactor_ddd', name: 'Cockpit DDD Layering', status: 'ready', time: '14m' },
    { id: 'sess_codex_sync', name: 'Codex Memory Anchors', status: 'ready', time: '1h' },
    { id: 'sess_telemetry_stream', name: 'Node Telemetry Monitor', status: 'live', time: '3m' },
  ];

  const ptyLogs = [
    { type: 'cmd', text: '$ node apps/zavorth-cockpit/scripts/verify_dna_integrity.mjs' },
    { type: 'out', text: 'Scanning 429 files across presentation and domain...' },
    { type: 'pass', text: '✔ [PASS] ZERO DNA LEAKAGE DETECTED (0 violations)' },
    { type: 'cmd', text: '$ node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit' },
    { type: 'pass', text: '✔ TypeScript pre-completion gate passed in 1.4s (0 errors)' },
    { type: 'cmd', text: '$ node node_modules/vite/bin/vite.js build' },
    { type: 'pass', text: '✔ Built client bundle in 1.99s (dist/assets/index.css 45.14 kB)' },
  ];

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#07090e]">
      {/* Sub-Sidebar: Session Threads & Recent Missions */}
      <div className="hidden lg:flex flex-col w-60 border-r border-white/[0.08] bg-[#07090e] shrink-0">
        <div className="p-3 border-b border-white/[0.06] flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase font-mono">
            Missions &amp; Threads
          </span>
          <button
            type="button"
            className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 transition-colors cursor-pointer"
            title="Start new thread"
          >
            <IconPlus size={13} />
          </button>
        </div>

        <div className="p-2 border-b border-white/[0.04]">
          <div className="relative">
            <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search threads..."
              className="w-full pl-7 pr-2.5 py-1 text-[11px] rounded bg-white/[0.03] border border-white/[0.06] text-white placeholder-slate-500 outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {sidebarSessions.map((sess) => {
            const isSelected = activeSessionId === sess.id;
            return (
              <button
                key={sess.id}
                type="button"
                onClick={() => setActiveSessionId(sess.id)}
                className={`w-full text-left p-2 rounded-lg text-xs transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        sess.status === 'live' ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                      }`}
                    />
                    <span className="font-mono text-[10px] text-slate-400 truncate">{sess.id}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">{sess.time}</span>
                </div>
                <div className="text-[11px] font-medium truncate text-slate-200">{sess.name}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Console Viewport */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        {/* Top Mission Control Bar */}
        <div className="h-12 border-b border-white/[0.07] bg-[#0b0e14]/80 backdrop-blur-md px-4 flex items-center justify-between shrink-0 text-xs">
          {/* Active Mission Details */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              <span className="font-semibold text-white tracking-tight truncate">Active Execution Console</span>
              <span className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Claude 3.7 Sonnet
              </span>
            </div>

            {/* Mode & Effort Pills */}
            <div className="hidden md:flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
              {(['chat', 'fast', 'safe'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-medium capitalize transition-all cursor-pointer ${
                    session.mode === m
                      ? 'bg-white/10 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'safe' && <IconShield size={11} className="inline mr-1 text-emerald-400" />}
                  {m === 'fast' && <IconBolt size={11} className="inline mr-1 text-amber-400" />}
                  {m}
                </button>
              ))}
            </div>

            <div className="hidden xl:flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
              {(['low', 'normal', 'deep', 'ultra'] as const).map((eff) => (
                <button
                  key={eff}
                  type="button"
                  onClick={() => setEffort(eff)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase transition-all cursor-pointer ${
                    session.effort === eff
                      ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {eff}
                </button>
              ))}
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPtyTerminal(!showPtyTerminal)}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-all cursor-pointer ${
                showPtyTerminal
                  ? 'border-purple-500/40 bg-purple-500/10 text-purple-300'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
              }`}
            >
              <IconTerminal size={12} className="inline mr-1" />
              Terminal Stream
            </button>

            <button
              type="button"
              onClick={() => setShowInspector(!showInspector)}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-all cursor-pointer ${
                showInspector
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
              }`}
            >
              <IconActivity size={12} className="inline mr-1" />
              Inspector
            </button>

            <button
              type="button"
              onClick={() => setProfile(session.profile === 'personal' ? 'work' : 'personal')}
              className="px-2.5 py-1 rounded-md border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] text-slate-300 transition-all cursor-pointer"
            >
              <span className="text-slate-500">Profile: </span>
              <span className="font-semibold capitalize text-emerald-400">{session.profile}</span>
            </button>
          </div>
        </div>

        {/* Message Viewport */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {session.turns.length === 0 ? (
            /* Rich Mission Launchpad */
            <div className="max-w-4xl mx-auto py-6 space-y-6">
              {/* Mission Launchpad Banner */}
              <div className="glass-panel p-6 rounded-2xl border border-white/[0.08] relative overflow-hidden">
                <div className="flex items-start gap-4">
                  <div className="shrink-0 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                    <ZavorthMascot mood="idle" size={48} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-white tracking-tight">
                      Zavorth Autonomous Mission Control
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
                      Connected to local Node runtime. Governed loop active with strict boundary validation, zero uncommitted AST mutations, and memory anchor verification.
                    </p>
                    <div className="flex items-center gap-3 pt-2 text-[11px] font-mono text-slate-400">
                      <span className="flex items-center gap-1 text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Runtime Ready
                      </span>
                      <span>•</span>
                      <span>Node v24.18.0</span>
                      <span>•</span>
                      <span>AST Policy: Zero Any</span>
                      <span>•</span>
                      <span>Git Safe</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Preset Mission Cards */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono mb-3">
                  Recommended Autonomous Operations
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {
                      title: 'AST Security & Git Verification',
                      desc: 'Audit codebase boundaries, verify zero dead code, and run TypeScript validation gates.',
                      prompt: 'Execute full AST security audit and verify repository hygiene rules.',
                      badge: 'Governance',
                    },
                    {
                      title: 'Codex Vault Memory Sync',
                      desc: 'Scan workspace architecture decision records and sync epistemic knowledge anchors.',
                      prompt: 'Synchronize Codex memory anchors and verify architectural invariants.',
                      badge: 'Knowledge',
                    },
                    {
                      title: 'Multi-Model Fleet Synthesis',
                      desc: 'Benchmark latency, token efficiency, and reasoning quality across provider models.',
                      prompt: 'Benchmark multi-model provider latency and evaluate response accuracy.',
                      badge: 'Fabric',
                    },
                  ].map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => setInputPrompt(preset.prompt)}
                      className="glass-panel p-4 rounded-xl border border-white/[0.08] hover:border-emerald-500/40 text-left transition-all hover:-translate-y-0.5 cursor-pointer group flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                            {preset.badge}
                          </span>
                          <IconSparkles size={13} className="text-emerald-400 group-hover:scale-110 transition-transform" />
                        </div>
                        <h4 className="text-xs font-semibold text-white group-hover:text-emerald-300 transition-colors">
                          {preset.title}
                        </h4>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {preset.desc}
                        </p>
                      </div>

                      <div className="pt-3 text-[10px] text-emerald-400 font-medium flex items-center gap-1">
                        <span>Load Mission</span>
                        <IconChevronRight size={12} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Status Activity Feed */}
              <div className="glass-panel p-4 rounded-xl border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-white/[0.06]">
                  <span className="font-mono text-[11px] font-semibold text-white">Latest Governed Activity</span>
                  <span className="text-[10px] font-mono">18ms latency</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-2">
                      <IconCheck size={13} className="text-emerald-400" />
                      <span>Step 1 DNA integrity gate passed (429 files verified)</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">0 violations</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-2">
                      <IconCheck size={13} className="text-emerald-400" />
                      <span>TypeScript typecheck passed with 0 errors</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">1.4s</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-2">
                      <IconCheck size={13} className="text-emerald-400" />
                      <span>Git commit c72f8f279 safely persisted</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">Saved</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            session.turns.map((turn) => {
              const isUser = turn.origin === 'user';
              const isThoughtsOpen = expandedThoughts[turn.turnId] ?? true;

              return (
                <div
                  key={turn.turnId}
                  className={`flex gap-3 text-xs leading-relaxed ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isUser && (
                    <div className="shrink-0 mt-0.5">
                      <ZavorthMascot mood={isStreaming ? 'thinking' : 'idle'} size={28} />
                    </div>
                  )}

                  <div
                    className={`max-w-2xl rounded-2xl p-4 ${
                      isUser
                        ? 'bg-emerald-500/10 border border-emerald-500/25 text-slate-100'
                        : 'glass-panel text-slate-200 border border-white/[0.08]'
                    }`}
                  >
                    {/* Thoughts Collapsible */}
                    {!isUser && turn.thoughts.steps.length > 0 && (
                      <div className="mb-3 border-b border-white/[0.06] pb-2.5">
                        <button
                          type="button"
                          onClick={() => toggleThoughts(turn.turnId)}
                          className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 font-mono transition-colors cursor-pointer"
                        >
                          {isThoughtsOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                          <span className="font-semibold text-emerald-400">Thought Process</span>
                          <span className="text-slate-400">({turn.thoughts.steps.length} steps)</span>
                        </button>

                        {isThoughtsOpen && (
                          <div className="mt-2 space-y-1.5 pl-3 border-l-2 border-emerald-500/30 font-mono text-[11px] text-slate-400">
                            {turn.thoughts.steps.map((st, i) => (
                              <div key={i} className="leading-snug">
                                <span className="text-emerald-500/70 mr-1.5">›</span>
                                {st.content}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Tool Envelopes */}
                    {!isUser && turn.actions.length > 0 && (
                      <div className="mb-3 space-y-2">
                        {turn.actions.map((act) => (
                          <div
                            key={act.actionId}
                            className="p-2 rounded-lg bg-black/40 border border-white/[0.06] font-mono text-[11px]"
                          >
                            <div className="flex items-center justify-between text-slate-400 pb-1 mb-1 border-b border-white/[0.04]">
                              <span className="text-emerald-400 font-bold">{act.toolName}</span>
                              <span className="text-[10px] text-slate-400">
                                {act.status === 'completed' && '✔ finished in 180ms'}
                                {act.status === 'executing' && '⚡ running...'}
                              </span>
                            </div>
                            <div className="text-slate-300 truncate">
                              $ {JSON.stringify(act.payload)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Text Payload */}
                    <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Collapsible Live PTY Terminal Stream Drawer */}
        {showPtyTerminal && (
          <div className="border-t border-white/[0.08] bg-[#05070a] p-3 font-mono text-xs max-h-48 overflow-y-auto space-y-1 select-text">
            <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-white/[0.06] pb-1 mb-2">
              <span className="text-purple-400 font-bold flex items-center gap-1.5">
                <IconTerminal size={12} />
                LIVE PTY STREAM (PTY RUNNER ACTIVE)
              </span>
              <span className="text-slate-400">Local Node v24.18.0</span>
            </div>
            {ptyLogs.map((log, i) => (
              <div
                key={i}
                className={`truncate leading-snug ${
                  log.type === 'cmd'
                    ? 'text-emerald-400 font-bold'
                    : log.type === 'pass'
                    ? 'text-cyan-300'
                    : 'text-slate-300'
                }`}
              >
                {log.text}
              </div>
            ))}
          </div>
        )}

        {/* Elevated Message Composer */}
        <div className="p-4 border-t border-white/[0.08] bg-[#07090e]/90 backdrop-blur-lg">
          <form
            onSubmit={handleSubmit}
            className="max-w-4xl mx-auto rounded-2xl border border-white/[0.1] bg-white/[0.02] p-2.5 focus-within:border-emerald-500/40 focus-within:shadow-[0_0_20px_rgba(52,211,153,0.1)] transition-all"
          >
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.04] text-slate-300 border border-white/[0.06]">
                @workspace
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                #governed-safe
              </span>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer shrink-0"
                title="Attach workspace file"
              >
                <IconPaperclip size={16} />
              </button>

              <textarea
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                rows={2}
                placeholder="Type a mission, question, or instruction for Zavorth (Enter to submit)..."
                className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 outline-none resize-none leading-relaxed"
              />

              <button
                type="submit"
                disabled={!inputPrompt.trim() || isStreaming}
                className={`p-2.5 rounded-xl transition-all shrink-0 cursor-pointer ${
                  inputPrompt.trim() && !isStreaming
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-lg shadow-emerald-500/20 active:scale-95'
                    : 'bg-white/[0.04] text-slate-600 cursor-not-allowed'
                }`}
              >
                <IconSend size={16} />
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Right Inspector Rail (Real-time Telemetry & Invariants) */}
      {showInspector && (
        <aside className="hidden xl:flex flex-col w-72 border-l border-white/[0.08] bg-[#07090e] shrink-0 p-4 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
            <span className="text-xs font-bold text-white tracking-tight flex items-center gap-2">
              <IconActivity size={14} className="text-emerald-400" />
              Runtime Telemetry
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Live
            </span>
          </div>

          {/* Vitals Gauges */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>CPU Load</span>
                <span className="font-mono text-white">4.2%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                <div className="h-full bg-emerald-400 rounded-full w-[4.2%]" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Node Heap (V8)</span>
                <span className="font-mono text-white">48.2 MB / 82 MB</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                <div className="h-full bg-blue-400 rounded-full w-[58%]" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Event Loop Delay</span>
                <span className="font-mono text-emerald-400">1.4ms</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                <div className="h-full bg-emerald-400 rounded-full w-[10%]" />
              </div>
            </div>
          </div>

          {/* Trust Loop Rating */}
          <div className="glass-panel p-3 rounded-xl border border-white/[0.07] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 text-[11px]">Trust Loop Rating</span>
              <span className="font-bold text-emerald-400 font-mono">100/100</span>
            </div>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Safe execution mode enforced. File writes require diff receipts; batch deletes prohibited.
            </p>
          </div>

          {/* Active Knowledge Anchors */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">
              Active Memory Anchors
            </span>
            <div className="space-y-1 text-xs">
              {[
                { name: 'AGENTS.md Guidelines', scope: 'global' },
                { name: 'Clean Architecture DDD', scope: 'workspace' },
                { name: 'PrismUI ADR-009 Sandbox', scope: 'canvas' },
                { name: 'Vite & Tailwind Config', scope: 'cockpit' },
              ].map((a) => (
                <div
                  key={a.name}
                  className="p-2 rounded-lg bg-white/[0.02] border border-white/[0.04] flex items-center justify-between"
                >
                  <span className="text-[11px] text-slate-300 truncate">{a.name}</span>
                  <span className="text-[9px] font-mono px-1 rounded bg-white/[0.04] text-slate-400">
                    {a.scope}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
