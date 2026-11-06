import React from 'react';
import { useGovernanceStore } from '@application/state/useGovernanceStore';
import { TactileButton } from '../../atoms/TactileButton';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconShieldCheck,
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconFileCode,
  IconClock,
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

  const active = selectedRequest || pendingApprovals[0];

  return (
    <div className="flex flex-col md:flex-row h-full overflow-hidden">
      {/* Left Column: Approvals Queue + Trust Score Card */}
      <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-white/[0.07] bg-black/20 flex flex-col shrink-0">
        {/* Score Header */}
        <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase font-mono font-bold text-slate-500 tracking-wider">
              Governance Posture
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold font-mono text-emerald-400">{score.score}</span>
              <span className="text-xs text-slate-400 capitalize">/ 100 ({score.posture})</span>
            </div>
          </div>
          <IconShieldCheck size={32} className="text-emerald-400/80" />
        </div>

        {/* Pending Requests List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          <div className="px-2 py-1 text-[10px] font-mono font-semibold uppercase text-slate-500">
            Pending Authorizations ({pendingApprovals.length})
          </div>

          {pendingApprovals.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 select-none">
              <IconShieldCheck size={28} className="mx-auto mb-2 text-slate-600" />
              All actions governed. Zero pending risks.
            </div>
          ) : (
            pendingApprovals.map((req) => {
              const isSelected = active?.requestId === req.requestId;
              return (
                <button
                  key={req.requestId}
                  type="button"
                  onClick={() => setSelectedRequestId(req.requestId)}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.08] border-emerald-500/30 text-white shadow-xs'
                      : 'bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <StatusPill
                      label={req.tier}
                      tone={req.tier === 'critical' ? 'rose' : req.tier === 'elevated' ? 'amber' : 'emerald'}
                    />
                    <span className="text-[10px] text-slate-500 font-mono">
                      {new Date(req.requestedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="text-xs font-semibold tracking-tight truncate">{req.title}</div>
                  <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{req.description}</div>
                </button>
              );
            })
          )}

          {/* Resolved History */}
          {resolvedApprovals.length > 0 && (
            <div className="pt-4">
              <div className="px-2 py-1 text-[10px] font-mono font-semibold uppercase text-slate-500">
                Resolved Decisions ({resolvedApprovals.length})
              </div>
              {resolvedApprovals.slice(0, 5).map((req) => (
                <div
                  key={req.requestId}
                  className="p-2.5 rounded-lg border border-white/[0.04] bg-white/[0.01] mb-1.5 text-xs text-slate-400"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate max-w-[160px] font-medium text-slate-300">{req.title}</span>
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

      {/* Right Column: Active Diff Viewer & Decision Controller */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090a0f]">
        {active ? (
          <>
            {/* Header / Meta */}
            <div className="p-4 border-b border-white/[0.07] bg-black/30 flex items-center justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white tracking-tight">{active.title}</h3>
                  <StatusPill
                    label={active.tier}
                    tone={active.tier === 'critical' ? 'rose' : active.tier === 'elevated' ? 'amber' : 'emerald'}
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1">{active.description}</p>
              </div>

              {active.decision === 'pending' && (
                <div className="flex items-center gap-2">
                  <TactileButton
                    variant="danger"
                    size="sm"
                    onClick={() => decide(active.requestId, 'denied')}
                    icon={<IconX size={14} />}
                  >
                    Deny
                  </TactileButton>
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() => decide(active.requestId, 'granted')}
                    icon={<IconCheck size={14} />}
                  >
                    Grant Approval
                  </TactileButton>
                </div>
              )}
            </div>

            {/* Mutation Diff Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 font-mono text-xs">
              {active.hunks.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  <IconFileCode size={32} className="mx-auto mb-2 text-slate-600" />
                  No direct file mutations attached. Action is execution-only.
                </div>
              ) : (
                active.hunks.map((hunk) => (
                  <div key={hunk.hunkId} className="glass-panel rounded-xl overflow-hidden border border-white/[0.08]">
                    <div className="px-3 py-2 bg-white/[0.04] border-b border-white/[0.06] flex items-center justify-between text-[11px] text-slate-300">
                      <div className="flex items-center gap-2">
                        <IconFileCode size={14} className="text-emerald-400" />
                        <span className="font-semibold">{hunk.targetPath}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="text-emerald-400">+{hunk.additions}</span>
                        <span className="text-rose-400">-{hunk.deletions}</span>
                      </div>
                    </div>
                    <pre className="p-3 text-[11px] leading-relaxed overflow-x-auto text-slate-300 bg-black/40">
                      {hunk.patch}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 select-none">
            <IconShieldCheck size={48} className="text-slate-700 mb-3" />
            <div className="text-sm font-semibold text-slate-300">Governance Gate Idle</div>
            <div className="text-xs text-slate-500 mt-1">Select an authorization from the queue to inspect diffs.</div>
          </div>
        )}
      </div>
    </div>
  );
};
