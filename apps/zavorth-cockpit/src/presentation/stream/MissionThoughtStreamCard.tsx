import React, { useState } from 'react';
import { IconBrain, IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import type { ThoughtStreamBlock } from '../../domain/mission/MissionTurn';

interface MissionThoughtStreamCardProps {
  readonly thoughts: ThoughtStreamBlock;
}

export const MissionThoughtStreamCard: React.FC<MissionThoughtStreamCardProps> = ({ thoughts }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="mb-3 rounded-xl bg-[#0c1017] border border-white/6 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between px-3.5 py-2 text-xs text-slate-400 hover:text-slate-200 hover:bg-white/4 transition-colors"
      >
        <div className="flex items-center gap-2">
          <IconBrain size={15} className={`text-emerald-400 ${thoughts.isStreaming ? 'animate-pulse' : ''}`} />
          <span className="font-medium">
            {thoughts.isStreaming ? 'Cognitive Reasoning In Progress...' : 'View Cognitive Reasoning'}
          </span>
          {thoughts.durationMs && (
            <span className="text-[11px] text-slate-500 font-mono">({(thoughts.durationMs / 1000).toFixed(1)}s)</span>
          )}
        </div>
        {isExpanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
      </button>

      {isExpanded && (
        <div className="px-3.5 py-2.5 bg-[#07090e]/80 border-t border-white/4 text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto custom-scrollbar">
          {thoughts.thoughts}
        </div>
      )}
    </div>
  );
};
