import React, { useState } from 'react';
import {
  IconLayoutKanban,
  IconArtboard,
  IconZoomIn,
  IconZoomOut,
  IconMaximize,
  IconPlus,
  IconShieldCheck,
  IconCheck,
  IconTerminal2,
  IconActivity,
  IconSparkles,
} from '@tabler/icons-react';

export type WorkboardTab = 'canvas' | 'mermaid' | 'kanban' | 'prism';

export interface WorkboardSectorProps {
  readonly onOpenSession?: (sessionId: string) => void;
  readonly onExecuteIntent?: (prompt: string) => void;
}

export const WorkboardSector: React.FC<WorkboardSectorProps> = ({
  onOpenSession,
  onExecuteIntent,
}) => {
  const [activeTab, setActiveTab] = useState<WorkboardTab>('canvas');
  const [zoomLevel, setZoomLevel] = useState(100);

  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(Math.max(prev + delta, 50), 150));
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#07090e]">
      {/* Workboard Header Bar with Tabs and Controls */}
      <div className="h-12 border-b border-white/[0.08] bg-[#090b10] px-4 flex items-center justify-between shrink-0 select-none text-xs">
        {/* Left: Tab Track */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
            {[
              { id: 'canvas' as const, label: 'Architecture Canvas', icon: <IconArtboard size={14} /> },
              { id: 'mermaid' as const, label: 'Mermaid Spec', icon: <IconActivity size={14} /> },
              { id: 'kanban' as const, label: 'Missions Kanban', icon: <IconLayoutKanban size={14} /> },
              { id: 'prism' as const, label: 'PrismUI Sandbox', icon: <IconSparkles size={14} /> },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/20 text-emerald-300 font-semibold shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Zoom & Canvas Actions */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-slate-400 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => handleZoom(-10)}
              className="p-1 hover:text-white transition-colors cursor-pointer"
              title="Zoom Out"
            >
              <IconZoomOut size={13} />
            </button>
            <span className="px-1 text-[10px] min-w-[32px] text-center text-white">{zoomLevel}%</span>
            <button
              type="button"
              onClick={() => handleZoom(10)}
              className="p-1 hover:text-white transition-colors cursor-pointer"
              title="Zoom In"
            >
              <IconZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(100)}
              className="px-1.5 py-0.5 rounded text-[10px] text-slate-500 hover:text-slate-300 hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              Reset
            </button>
          </div>

          <button
            type="button"
            className="p-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-slate-400 hover:text-white transition-all cursor-pointer"
            title="Toggle Fullscreen"
          >
            <IconMaximize size={14} />
          </button>
        </div>
      </div>

      {/* Main Board Viewport */}
      <div className="flex-1 overflow-auto p-6 relative">
        <div
          className="transition-transform duration-150 origin-top-left"
          style={{ transform: `scale(${zoomLevel / 100})` }}
        >
          {/* TAB 1: ARCHITECTURE CANVAS */}
          {activeTab === 'canvas' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div>
                  <h2 className="text-base font-bold text-white tracking-tight">
                    Sovereign Domain Architecture Canvas
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Live visual topology of Zavorth's DDD aggregates, ports, and infrastructure adapters.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Pure DDD Bound
                </span>
              </div>

              {/* Node Graph Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Domain Layer Node */}
                <div className="glass-panel p-5 rounded-2xl border border-emerald-500/30 space-y-3 shadow-lg">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold uppercase">
                      Domain Layer
                    </span>
                    <IconShieldCheck size={16} className="text-emerald-400" />
                  </div>
                  <h3 className="text-sm font-bold text-white">Aggregates & Value Objects</h3>
                  <div className="space-y-1.5 text-xs text-slate-300 font-mono">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • SessionAggregate (Turns, Actions, Thoughts)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • TrustLoopAggregate (SecurityHunk, Score)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • CodexAggregate (MemoryAnchor, Scopes)
                    </div>
                  </div>
                </div>

                {/* Application Layer Node */}
                <div className="glass-panel p-5 rounded-2xl border border-blue-500/30 space-y-3 shadow-lg">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 font-bold uppercase">
                      Application Layer
                    </span>
                    <IconTerminal2 size={16} className="text-blue-400" />
                  </div>
                  <h3 className="text-sm font-bold text-white">Use Cases & Inversion of Control</h3>
                  <div className="space-y-1.5 text-xs text-slate-300 font-mono">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • SubmitTurnUseCase (Async stream)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • DecideApprovalUseCase (Receipt audit)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • IGatewayTransportPort (Transport contract)
                    </div>
                  </div>
                </div>

                {/* Infrastructure Layer Node */}
                <div className="glass-panel p-5 rounded-2xl border border-purple-500/30 space-y-3 shadow-lg">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 font-bold uppercase">
                      Infrastructure Layer
                    </span>
                    <IconActivity size={16} className="text-purple-400" />
                  </div>
                  <h3 className="text-sm font-bold text-white">Pluggable Adapters & Runtime</h3>
                  <div className="space-y-1.5 text-xs text-slate-300 font-mono">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • ZavorthGatewayHttpAdapter (IPC & WS)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • DocumentThemeAdapter (CSS tokens)
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.04]">
                      • LocalNodeRuntime (Heartbeat: 18ms)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MERMAID SPEC VIEW */}
          {activeTab === 'mermaid' && (
            <div className="space-y-4 max-w-4xl">
              <div className="border-b border-white/[0.06] pb-3">
                <h2 className="text-base font-bold text-white tracking-tight">Agent Execution Graph</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Flowchart representation of sovereign turn synthesis and AST verification gates.
                </p>
              </div>

              <div className="glass-panel p-6 rounded-2xl border border-white/[0.08] font-mono text-xs text-emerald-300 space-y-2 bg-[#05070a]">
                <div className="text-slate-500 text-[11px] mb-2">// Directed Autonomous Workflow Graph</div>
                <div>User Prompt ──&gt; Boundary Validator (Zod Schema)</div>
                <div className="pl-6">├── Valid ──&gt; Neural Turn Context Loader</div>
                <div className="pl-12">├── Codex Memory Anchors Injected</div>
                <div className="pl-12">├── LLM Deliberation (Claude 3.7 Sonnet)</div>
                <div className="pl-18">├── Tool Requested ──&gt; Trust Loop Gate</div>
                <div className="pl-24">├── Governed Tier: Diff Inspection Required</div>
                <div className="pl-24">└── Readonly Tier: Auto-execution ──&gt; Output Receipt</div>
                <div className="pl-6">└── Invalid ──&gt; Reject Turn &amp; Log Diagnostic</div>
              </div>
            </div>
          )}

          {/* TAB 3: MISSIONS KANBAN */}
          {activeTab === 'kanban' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div>
                  <h2 className="text-base font-bold text-white tracking-tight">Active Missions Board</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Live operational stages across autonomous agent fleet runs.
                  </p>
                </div>
                <button
                  type="button"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-semibold text-xs transition-all hover:bg-emerald-400 cursor-pointer"
                >
                  <IconPlus size={14} />
                  <span>New Task</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Column 1: Backlog */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-slate-400 px-1">
                    <span>BACKLOG (1)</span>
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                  </div>
                  <div className="glass-panel p-3.5 rounded-xl border border-white/[0.06] space-y-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/[0.04] text-slate-400">
                      Telemetry
                    </span>
                    <div className="text-xs font-semibold text-white">Event Loop Delay Sampling</div>
                    <p className="text-[11px] text-slate-400">Fine-tune microsecond timer granularity on local node.</p>
                  </div>
                </div>

                {/* Column 2: Executing */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-emerald-400 px-1">
                    <span>EXECUTING (2)</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <div className="glass-panel p-3.5 rounded-xl border border-emerald-500/30 space-y-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                      Security
                    </span>
                    <div className="text-xs font-semibold text-white">Workspace AST Security Audit</div>
                    <p className="text-[11px] text-slate-400">Auditing invariants across domain boundaries.</p>
                  </div>
                </div>

                {/* Column 3: Governed Review */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-blue-400 px-1">
                    <span>AWAITING APPROVAL (1)</span>
                    <span className="w-2 h-2 rounded-full bg-blue-400" />
                  </div>
                  <div className="glass-panel p-3.5 rounded-xl border border-blue-500/30 space-y-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 font-bold">
                      Trust Loop
                    </span>
                    <div className="text-xs font-semibold text-white">Production Vite Bundle Hunk</div>
                    <p className="text-[11px] text-slate-400">Review 34.2 kB production CSS output diff.</p>
                  </div>
                </div>

                {/* Column 4: Done */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-slate-400 px-1">
                    <span>COMPLETED (3)</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </div>
                  <div className="glass-panel p-3.5 rounded-xl border border-white/[0.06] space-y-2 opacity-80">
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/[0.04] text-slate-400">
                      Step 1 Done
                    </span>
                    <div className="text-xs font-semibold text-white">Official Green Mascot &amp; Styles Suite</div>
                    <p className="text-[11px] text-slate-400">384 files committed with 0% DNA leakage.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PRISMUI SANDBOX (ADR-009) */}
          {activeTab === 'prism' && (
            <div className="space-y-6 max-w-5xl">
              <div className="border-b border-white/[0.06] pb-3">
                <h2 className="text-base font-bold text-white tracking-tight">
                  PrismUI Sovereign Morphic Sandbox (ADR-009)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Native macro-templates rendering in sandboxed canvas with 60-70% token economy.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Metric Card Macro-Template */}
                <div className="glass-panel p-5 rounded-2xl border border-white/[0.08] space-y-3">
                  <div className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                    Template: metric-card
                  </div>
                  <div className="text-center py-6">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold font-mono">
                      Trust Loop Compliance
                    </div>
                    <div className="text-4xl font-bold font-mono text-emerald-400 my-2">100%</div>
                    <div className="text-xs text-slate-400">Zero policy violations across 429 files</div>
                  </div>
                </div>

                {/* Chart View Macro-Template */}
                <div className="glass-panel p-5 rounded-2xl border border-white/[0.08] space-y-3">
                  <div className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                    Template: chart-view
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white">Token Burn vs Prompt Throughput</div>
                    <div className="flex items-end gap-2 h-28 pt-4 pb-2 border-b border-white/[0.08]">
                      {[40, 65, 85, 55, 95].map((h, i) => (
                        <div
                          key={i}
                          className="flex-1 bg-emerald-500 rounded-t-md hover:bg-emerald-400 transition-colors"
                          style={{ height: `${h}%` }}
                        />
                      ))}
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-500">
                      <span>Mon</span>
                      <span>Tue</span>
                      <span>Wed</span>
                      <span>Thu</span>
                      <span>Fri</span>
                    </div>
                  </div>
                </div>

                {/* Interactive Action Macro-Template */}
                <div className="glass-panel p-5 rounded-2xl border border-emerald-500/20 space-y-3 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-emerald-400 uppercase font-bold">
                      Template: interactive-action-dispatch
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300">
                      Channel: zavorth:prism:intent
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-black/30 border border-white/[0.04]">
                    <div>
                      <div className="text-xs font-bold text-white">Trigger Governed Security Audit</div>
                      <div className="text-[11px] text-slate-400">
                        Dispatches bi-directional intent directly to the agent runtime harness.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onExecuteIntent?.('Run security audit on workspace boundaries and AST invariants')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all shadow-md cursor-pointer"
                    >
                      Dispatch Intent
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
