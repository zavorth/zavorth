import React, { useState } from 'react';
import {
  IconShieldCheck,
  IconCheck,
  IconX,
  IconFileCode,
  IconAlertTriangle,
} from '@tabler/icons-react';
import type { TrustLoopStore } from '@application/state/useTrustLoopStore';
import type { DangerRating } from '@domain/governance/ApprovalRequest';

interface TrustLoopSectorProps {
  readonly trustStore: TrustLoopStore;
}

const DANGER_STYLES: Record<DangerRating, string> = {
  safe: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  caution: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  high_impact: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  critical_danger: 'bg-red-500/20 text-red-300 border-red-500/40',
};

export const TrustLoopSector: React.FC<TrustLoopSectorProps> = ({ trustStore }) => {
  const [comment, setComment] = useState('');
  const { pendingRequests, selectedRequestId, selectRequest, decide } = trustStore;

  const activeRequest = pendingRequests.find((r) => r.id === selectedRequestId) ?? pendingRequests[0];

  const handleDecision = async (approved: boolean) => {
    if (!activeRequest) return;
    await decide(activeRequest.id, approved, comment.trim() ? comment.trim() : undefined);
    setComment('');
  };

  return (
    <div className="h-full flex flex-col space-y-4 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          <IconShieldCheck size={20} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100">Trust Loop Human-in-the-Loop Governance</h1>
          <p className="text-xs text-slate-400">Security gates, proposed filesystem diff inspection, and authorization policies</p>
        </div>
      </div>

      {pendingRequests.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 rounded-2xl bg-[#0c1017] border border-white/6 text-center">
          <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-3 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
            <IconShieldCheck size={36} />
          </div>
          <h2 className="text-sm font-bold text-slate-100 mb-1">All Boundaries Governed & Clear</h2>
          <p className="text-xs text-slate-400 max-w-md">
            No pending security approvals required. All autonomous agents are operating within designated read-only or sandboxed boundaries.
          </p>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 overflow-hidden">
          {/* Requests List Column */}
          <div className="rounded-2xl bg-[#0c1017] border border-white/6 p-3 space-y-2 overflow-y-auto custom-scrollbar">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 py-1">
              Pending Actions ({pendingRequests.length})
            </h3>
            {pendingRequests.map((req) => {
              const isSelected = req.id === activeRequest?.id;
              return (
                <div
                  key={req.id}
                  onClick={() => selectRequest(req.id)}
                  role="button"
                  tabIndex={0}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#07090e] border-white/6 text-slate-300 hover:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold">{req.actionType}</span>
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${DANGER_STYLES[req.dangerRating]}`}>
                      {req.dangerRating.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate font-mono">{req.targetResource}</div>
                </div>
              );
            })}
          </div>

          {/* Active Request Details & Diff Inspector */}
          {activeRequest && (
            <div className="md:col-span-2 rounded-2xl bg-[#0c1017] border border-white/6 p-4 flex flex-col justify-between overflow-hidden">
              <div className="space-y-4 overflow-y-auto custom-scrollbar pr-1">
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-100">{activeRequest.actionType}</h2>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${DANGER_STYLES[activeRequest.dangerRating]}`}>
                      {activeRequest.dangerRating.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{activeRequest.justification}</p>
                </div>

                {/* Diff Viewer */}
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium mb-1.5">
                    <IconFileCode size={15} />
                    <span className="font-mono text-slate-300">{activeRequest.targetResource}</span>
                  </div>

                  <div className="rounded-xl bg-black/80 border border-white/6 font-mono text-xs overflow-x-auto p-3 custom-scrollbar">
                    {activeRequest.hunks.map((hunk, hIdx) => (
                      <div key={hIdx} className="space-y-0.5">
                        <div className="text-slate-500 text-[11px] mb-1">{hunk.header}</div>
                        {hunk.lines.map((line, lIdx) => (
                          <div
                            key={lIdx}
                            className={`px-1.5 py-0.5 rounded ${
                              line.type === 'add'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : line.type === 'delete'
                                ? 'bg-red-500/20 text-red-300 line-through opacity-80'
                                : 'text-slate-400'
                            }`}
                          >
                            {line.content}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Feedback Comment Input */}
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Optional Operator Guidance / Feedback</label>
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Provide specific adjustment instructions..."
                    className="w-full bg-[#07090e] border border-white/8 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/6 shrink-0 mt-4">
                <button
                  type="button"
                  onClick={() => void handleDecision(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30 flex items-center gap-1.5 transition-all"
                >
                  <IconX size={15} stroke={2.5} />
                  Deny Action
                </button>
                <button
                  type="button"
                  onClick={() => void handleDecision(true)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400 flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                >
                  <IconCheck size={15} stroke={2.5} />
                  Authorize Mutation
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
