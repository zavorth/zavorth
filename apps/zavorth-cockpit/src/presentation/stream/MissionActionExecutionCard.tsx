import React, { useState } from 'react';
import {
  IconTool,
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconChevronDown,
  IconChevronRight,
  IconFileCode,
} from '@tabler/icons-react';
import type { MissionActionEnvelope } from '../../domain/mission/MissionActionEnvelope';

interface MissionActionExecutionCardProps {
  readonly action: MissionActionEnvelope;
  readonly onApprove?: (actionId: string) => void;
  readonly onReject?: (actionId: string) => void;
}

export const MissionActionExecutionCard: React.FC<MissionActionExecutionCardProps> = ({
  action,
  onApprove,
  onReject,
}) => {
  const [isExpanded, setIsExpanded] = useState(action.status === 'pending_approval');

  const isPending = action.status === 'pending_approval';
  const isExecuting = action.status === 'executing';
  const isSuccess = action.status === 'success';
  const isFailed = action.status === 'failed';

  return (
    <div
      className={`mb-3 rounded-xl overflow-hidden border transition-all ${
        isPending
          ? 'bg-amber-950/20 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.1)]'
          : isFailed
          ? 'bg-red-950/20 border-red-500/40'
          : 'bg-[#0c1017] border-white/6'
      }`}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`p-1.5 rounded-lg ${
              isPending
                ? 'bg-amber-500/20 text-amber-400'
                : isSuccess
                ? 'bg-emerald-500/20 text-emerald-400'
                : isFailed
                ? 'bg-red-500/20 text-red-400'
                : 'bg-blue-500/20 text-blue-400'
            }`}
          >
            <IconTool size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-200 font-mono">{action.toolName}</span>
              <span
                className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                  isPending
                    ? 'bg-amber-500/20 text-amber-300'
                    : isSuccess
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : isFailed
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-blue-500/20 text-blue-300'
                }`}
              >
                {action.status.toUpperCase()}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{action.intentDescription}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isPending && onApprove && onReject && (
            <div className="flex items-center gap-1.5 mr-2">
              <button
                type="button"
                onClick={() => onApprove(action.actionId)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 flex items-center gap-1 transition-all"
              >
                <IconCheck size={13} stroke={2.5} />
                Approve
              </button>
              <button
                type="button"
                onClick={() => onReject(action.actionId)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 flex items-center gap-1 transition-all"
              >
                <IconX size={13} stroke={2.5} />
                Deny
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="p-1 rounded text-slate-400 hover:text-slate-200 transition-colors"
          >
            {isExpanded ? <IconChevronDown size={15} /> : <IconChevronRight size={15} />}
          </button>
        </div>
      </div>

      {/* Expanded Details Body */}
      {isExpanded && (
        <div className="px-3.5 py-3 bg-[#07090e]/70 border-t border-white/4 space-y-2.5 text-xs">
          {/* Diff Hunk */}
          {action.diffHunk && (
            <div>
              <div className="flex items-center gap-1.5 text-slate-400 mb-1 font-medium text-[11px]">
                <IconFileCode size={13} />
                <span>Proposed Code Mutation</span>
              </div>
              <pre className="p-2.5 bg-black/60 rounded-lg border border-white/6 font-mono text-[11px] text-slate-300 overflow-x-auto custom-scrollbar">
                {action.diffHunk}
              </pre>
            </div>
          )}

          {/* Parameters */}
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Parameters</span>
            <pre className="mt-1 p-2 bg-black/40 rounded-lg border border-white/4 font-mono text-[11px] text-slate-300 overflow-x-auto custom-scrollbar">
              {JSON.stringify(action.parameters, null, 2)}
            </pre>
          </div>

          {/* Execution Result */}
          {action.result && (
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">Result</span>
              <pre className="mt-1 p-2 bg-black/40 rounded-lg border border-emerald-500/20 font-mono text-[11px] text-emerald-200 overflow-x-auto custom-scrollbar">
                {typeof action.result === 'string' ? action.result : JSON.stringify(action.result, null, 2)}
              </pre>
            </div>
          )}

          {/* Execution Error */}
          {action.error && (
            <div className="flex items-start gap-2 p-2 rounded-lg bg-red-950/40 border border-red-500/30 text-red-300 text-xs">
              <IconAlertTriangle size={15} className="shrink-0 mt-0.5 text-red-400" />
              <span>{action.error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
