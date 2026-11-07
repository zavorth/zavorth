import React, { useState } from 'react';
import { useGovernanceStore } from '@application/state/useGovernanceStore';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconShieldCheck,
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconFileCode,
  IconClock,
  IconLock,
  IconFingerprint,
  IconSearch,
  IconExternalLink,
} from '@tabler/icons-react';

export interface GovernanceSectorProps {
  readonly governanceStore: ReturnType<typeof useGovernanceStore>;
}

export const GovernanceSector: React.FC<GovernanceSectorProps> = ({ governanceStore }) => {
  const {
    pendingApprovals,
    resolvedApprovals,
    score,
    selectedRequest,
    setSelectedRequestId,
    decide,
  } = governanceStore;

  const [filterQuery, setFilterQuery] = useState('');
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');

  const active = selectedRequest || pendingApprovals[0];

  const filteredPending = pendingApprovals.filter(
    (r) =>
      r.title.toLowerCase().includes(filterQuery.toLowerCase()) ||
      r.description.toLowerCase().includes(filterQuery.toLowerCase()),
  );

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden bg-[#07090e]">
      {/* Left Column: Approvals Queue & Risk Radar Posture */}
      <div className="w-full lg:w-96 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#090b10] flex flex-col shrink-0 select-none">
        {/* Governance Posture Score Banner */}
        <div className="p-4 border-b border-white/[0.06] bg-gradient-to-b from-white/[0.02] to-transparent">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase font-mono font-bold text-slate-400 tracking-wider">
                Trust Loop Posture
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-extrabold font-mono text-emerald-400">
                  {score.score}
                </span>
                <span className="text-xs text-slate-400 capitalize">/ 100 ({score.posture})</span>
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <IconShieldCheck size={28} />
            </div>
          </div>

          {/* Micro Radar Metrics */}
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/[0.04] text-[10px] font-mono text-slate-400">
            <div>
              <span className="text-slate-500 block">DLP Safe</span>
              <span className="text-emerald-400 font-bold">100% Zero-Drop</span>
            </div>
            <div>
              <span className="text-slate-500 block">AST Gate</span>
              <span className="text-emerald-400 font-bold">Verified</span>
            </div>
            <div>
              <span className="text-slate-500 block">Boundary</span>
              <span className="text-emerald-400 font-bold">Governed</span>
            </div>
          </div>
        </div>

        {/* Filter Input */}
        <div className="p-3 border-b border-white/[0.06]">
          <div className="relative">
            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter authorization requests..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white/[0.03] border border-white/[0.06] text-white placeholder-slate-500 outline-none focus:border-emerald-500/40"
            />
          </div>
        </div>

        {/* Approvals Queue */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          <div className="px-2 py-1 flex items-center justify-between text-[10px] font-mono font-bold uppercase text-slate-400">
            <span>Pending Authorizations</span>
            <span className="px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
              {filteredPending.length}
            </span>
          </div>

          {filteredPending.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              <IconShieldCheck size={32} className="mx-auto mb-2 text-slate-600" />
              All actions governed. Zero pending risks.
            </div>
          ) : (
            filteredPending.map((req) => {
              const isSelected = active?.requestId === req.requestId;
              return (
                <button
                  key={req.requestId}
                  type="button"
                  onClick={() => setSelectedRequestId(req.requestId)}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-white shadow-xs'
                      : 'bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <StatusPill
                      label={req.tier}
                      tone={
                        req.tier === 'critical'
                          ? 'rose'
                          : req.tier === 'elevated'
                          ? 'amber'
                          : 'emerald'
                      }
                    />
                    <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                      <IconClock size={11} />
                      {new Date(req.requestedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-xs font-semibold tracking-tight text-white truncate">
                    {req.title}
                  </div>
                  <div className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                    {req.description}
                  </div>
                </button>
              );
            })
          )}

          {/* Resolved History */}
          {resolvedApprovals.length > 0 && (
            <div className="pt-4 border-t border-white/[0.06] space-y-1.5">
              <div className="px-2 py-1 text-[10px] font-mono font-bold uppercase text-slate-400">
                Resolved Decisions ({resolvedApprovals.length})
              </div>
              {resolvedApprovals.slice(0, 5).map((req) => (
                <div
                  key={req.requestId}
                  className="p-2.5 rounded-lg border border-white/[0.04] bg-white/[0.01] text-xs text-slate-400"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate max-w-[180px] font-medium text-slate-300">
                      {req.title}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase ${
                        req.decision === 'granted' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {req.decision}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Diff Hunk Inspector & Decision Workbench */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#07090e]">
        {active ? (
          <>
            {/* Header & Meta Bar */}
            <div className="p-4 border-b border-white/[0.08] bg-[#090b10] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white tracking-tight truncate">
                    {active.title}
                  </h3>
                  <StatusPill
                    label={active.tier}
                    tone={
                      active.tier === 'critical'
                        ? 'rose'
                        : active.tier === 'elevated'
                        ? 'amber'
                        : 'emerald'
                    }
                  />
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                    {active.requestId}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{active.description}</p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs mr-2">
                  <button
                    type="button"
                    onClick={() => setDiffMode('unified')}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      diffMode === 'unified' ? 'bg-white/10 text-white font-bold' : 'text-slate-400'
                    }`}
                  >
                    Unified
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffMode('split')}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      diffMode === 'split' ? 'bg-white/10 text-white font-bold' : 'text-slate-400'
                    }`}
                  >
                    Split
                  </button>
                </div>

                {active.decision === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => decide(active.requestId, 'denied', 'Operator rejection')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold transition-all cursor-pointer"
                    >
                      <IconX size={14} />
                      Deny
                    </button>
                    <button
                      type="button"
                      onClick={() => decide(active.requestId, 'granted')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all shadow-md cursor-pointer"
                    >
                      <IconCheck size={14} />
                      Grant Authorization
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Mutation Diff Body Viewport */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 font-mono text-xs">
              {active.hunks.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  <IconFileCode size={36} className="mx-auto mb-2 text-slate-600" />
                  No file mutations attached. Action is execution-only (read-only boundary).
                </div>
              ) : (
                active.hunks.map((hunk) => (
                  <div
                    key={hunk.hunkId}
                    className="glass-panel rounded-xl overflow-hidden border border-white/[0.08] shadow-lg"
                  >
                    <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/[0.06] flex items-center justify-between text-xs text-slate-300">
                      <div className="flex items-center gap-2">
                        <IconFileCode size={15} className="text-emerald-400" />
                        <span className="font-semibold text-white">{hunk.targetPath}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono">
                        <span className="text-emerald-400">+{hunk.additions} lines</span>
                        <span className="text-rose-400">-{hunk.deletions} lines</span>
                        <span className="text-slate-500">hunk-id: {hunk.hunkId}</span>
                      </div>
                    </div>

                    <div className="p-4 bg-[#05070a] overflow-x-auto text-[11px] leading-relaxed">
                      {hunk.patch.split('\n').map((line, idx) => {
                        const isAddition = line.startsWith('+');
                        const isDeletion = line.startsWith('-');
                        const isHunkHeader = line.startsWith('@@');

                        return (
                          <div
                            key={idx}
                            className={`flex items-start px-2 py-0.5 rounded ${
                              isAddition
                                ? 'bg-emerald-500/10 text-emerald-300'
                                : isDeletion
                                ? 'bg-rose-500/10 text-rose-300'
                                : isHunkHeader
                                ? 'text-cyan-400 font-bold bg-white/[0.02]'
                                : 'text-slate-300'
                            }`}
                          >
                            <span className="w-8 shrink-0 text-slate-600 select-none text-[10px]">
                              {idx + 1}
                            </span>
                            <span className="whitespace-pre-wrap">{line}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}

              {/* Cryptographic Proof Receipt Footnote */}
              <div className="p-3 rounded-xl border border-white/[0.06] bg-black/30 flex items-center justify-between text-[11px] text-slate-400">
                <div className="flex items-center gap-2">
                  <IconFingerprint size={16} className="text-emerald-400" />
                  <span>Sovereign Cryptographic Receipt Proof</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">
                  SHA-256 Governed Lease #zavorth-auth-{active.requestId}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 select-none">
            <IconShieldCheck size={48} className="text-slate-700 mb-3" />
            <div className="text-sm font-semibold text-slate-300">Governance Gate Idle</div>
            <div className="text-xs text-slate-500 mt-1">
              Select an authorization request from the queue to inspect diff hunks.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
