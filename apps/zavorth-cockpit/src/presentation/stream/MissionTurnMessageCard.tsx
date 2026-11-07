import React from 'react';
import { IconUser } from '@tabler/icons-react';
import { ZavorthMascot } from '../mascot/ZavorthMascot';
import { MissionThoughtStreamCard } from './MissionThoughtStreamCard';
import { MissionActionExecutionCard } from './MissionActionExecutionCard';
import type { MissionTurn } from '../../domain/mission/MissionTurn';

interface MissionTurnMessageCardProps {
  readonly turn: MissionTurn;
  readonly onApproveAction?: (actionId: string) => void;
  readonly onRejectAction?: (actionId: string) => void;
}

export const MissionTurnMessageCard: React.FC<MissionTurnMessageCardProps> = ({
  turn,
  onApproveAction,
  onRejectAction,
}) => {
  const isOperator = turn.participant === 'operator';

  if (isOperator) {
    return (
      <div className="flex items-start gap-3 py-3 px-4 rounded-2xl bg-white/[0.02] border border-white/4 my-2 max-w-3xl ml-auto">
        <div className="flex-1 min-w-0 text-right">
          <div className="flex items-center justify-end gap-2 mb-1">
            <span className="text-xs font-semibold text-slate-300">Operator</span>
            <span className="text-[10px] text-slate-500 font-mono">
              {new Date(turn.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <div className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed select-text">
            {turn.content}
          </div>
        </div>
        <div className="w-8 h-8 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300 shrink-0">
          <IconUser size={18} />
        </div>
      </div>
    );
  }

  // Agent turn
  return (
    <div className="flex items-start gap-3 py-3 px-4 rounded-2xl bg-[#0c1017]/70 border border-white/6 my-2 max-w-4xl mr-auto">
      <div className="w-8 h-8 rounded-xl bg-emerald-950/40 border border-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
        <ZavorthMascot mood={turn.isStreaming ? 'streaming' : 'idle'} size={24} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-emerald-400">Zavorth Autonomous Agent</span>
            {turn.modelId && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/4 text-slate-400 border border-white/6">
                {turn.modelId}
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-500 font-mono">
            {new Date(turn.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {/* Thought Stream Block */}
        {turn.thoughts && <MissionThoughtStreamCard thoughts={turn.thoughts} />}

        {/* Tool Actions Envelopes */}
        {turn.actions.map((action) => (
          <MissionActionExecutionCard
            key={action.actionId}
            action={action}
            onApprove={onApproveAction}
            onReject={onRejectAction}
          />
        ))}

        {/* Main Content */}
        {turn.content ? (
          <div className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed select-text">
            {turn.content}
            {turn.isStreaming && (
              <span className="inline-block w-2 h-4 ml-1 bg-emerald-400 animate-pulse rounded-sm align-middle" />
            )}
          </div>
        ) : turn.isStreaming ? (
          <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>Formulating sovereign strategy...</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};
