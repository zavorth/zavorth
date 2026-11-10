import React, { useState } from 'react';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { ReasoningWheelIcon } from './ReasoningWheelIcon';
import { ThinkingStepNode, ThinkingStep } from './ThinkingStepNode';

export interface ThinkingTimelineProps {
  readonly thinkingText?: string;
  readonly elapsedSeconds?: number;
  readonly isCompleted?: boolean;
  readonly activeStatusText?: string;
  readonly steps?: readonly ThinkingStep[];
  readonly isDharmaPulse?: boolean;
}

export const ThinkingTimeline: React.FC<ThinkingTimelineProps> = ({
  thinkingText = 'Evaluating AST imports and verifying zero-regression invariants for sovereign clean-room desktop architecture...',
  elapsedSeconds = 3.4,
  isCompleted = true,
  activeStatusText = 'Thinking...',
  steps = [],
  isDharmaPulse = false,
}) => {
  const [isThoughtOpen, setIsThoughtOpen] = useState(false);

  return (
    <div className="flex flex-col gap-1 select-none text-[12.5px] py-0.5">
      {/* Trigger Row: Stepped Mechanical Gear + Shimmer Label + Timer */}
      <button
        onClick={() => setIsThoughtOpen(!isThoughtOpen)}
        className="flex items-center gap-2 py-0.5 text-[#6c6978] hover:text-[#dedbe8] transition-colors cursor-pointer w-fit group"
      >
        <ReasoningWheelIcon
          isRunning={!isCompleted}
          isPulse={isDharmaPulse}
          size={14}
        />

        <div className="flex items-center gap-1.5">
          <span
            className={`font-normal transition-colors ${
              isCompleted
                ? 'text-[#8e8b9a]'
                : 'thinking-shimmer font-medium text-[#ededef]'
            }`}
          >
            {isCompleted ? 'Thought for' : activeStatusText}
          </span>
          <span className="font-mono text-[11px] text-[#555260] group-hover:text-[#8e8b9a] transition-colors">
            {elapsedSeconds}s
          </span>
        </div>

        {isThoughtOpen ? (
          <IconChevronDown size={11} className="text-[#555260] group-hover:text-[#8e8b9a]" />
        ) : (
          <IconChevronRight size={11} className="text-[#555260] group-hover:text-[#8e8b9a]" />
        )}
      </button>

      {/* Thought Content Drawer */}
      {isThoughtOpen && thinkingText && (
        <div className="ml-2 pl-3.5 border-l border-[#23222a] py-1 text-[11.5px] leading-relaxed text-[#726f7e] select-text max-w-xl">
          {thinkingText}
        </div>
      )}

      {/* 1px Hairline Timeline Spine with Stepped Tool Executions */}
      {steps.length > 0 && (!isCompleted || isThoughtOpen) && (
        <div className="ml-2 pl-3.5 border-l border-[#23222a] mt-0.5 flex flex-col gap-0.5">
          {steps.map((step) => (
            <ThinkingStepNode key={step.id} step={step} />
          ))}
        </div>
      )}
    </div>
  );
};
