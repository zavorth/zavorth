import React, { useState } from 'react';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { ReasoningWheelIcon } from './ReasoningWheelIcon';
import { useTranslator } from '@zavorth/ui';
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
  thinkingText,
  elapsedSeconds,
  isCompleted = true,
  activeStatusText,
  steps = [],
  isDharmaPulse = false,
}) => {
  const t = useTranslator();
  const [isThoughtOpen, setIsThoughtOpen] = useState(false);
  const hasElapsedSeconds =
    typeof elapsedSeconds === 'number' && Number.isFinite(elapsedSeconds) && elapsedSeconds >= 0;
  const statusLabel = isCompleted && hasElapsedSeconds
    ? 'Thought for'
    : activeStatusText ?? t('chat.bubble.thinking');

  return (
    <div className="flex flex-col gap-1 select-none text-[12.5px] py-0.5">
      {/* Trigger Row: Stepped Mechanical Gear + Shimmer Label + Timer */}
      <button
        onClick={() => setIsThoughtOpen(!isThoughtOpen)}
        className="flex items-center gap-2 py-0.5 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer w-fit group"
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
                ? 'text-zv-secondary'
                : 'thinking-shimmer font-medium text-zv-primary'
            }`}
          >
            {statusLabel}
          </span>
          {hasElapsedSeconds && (
            <span className="font-mono text-[11px] text-zv-disabled group-hover:text-zv-primary transition-colors">
              {elapsedSeconds}{t('common.seconds')}
            </span>
          )}
        </div>

        {isThoughtOpen ? (
          <IconChevronDown size={11} className="text-zv-disabled group-hover:text-zv-primary" />
        ) : (
          <IconChevronRight size={11} className="text-zv-disabled group-hover:text-zv-primary" />
        )}
      </button>

      {/* Thought Content Drawer */}
      {isThoughtOpen && thinkingText && (
        <div className="ml-2 pl-3.5 border-l border-zv-line py-1 text-[11.5px] leading-relaxed text-zv-muted select-text max-w-xl">
          {thinkingText}
        </div>
      )}

      {/* 1px Hairline Timeline Spine with Stepped Tool Executions */}
      {steps.length > 0 && (!isCompleted || isThoughtOpen) && (
        <div className="ml-2 pl-3.5 border-l border-zv-line mt-0.5 flex flex-col gap-0.5">
          {steps.map((step) => (
            <ThinkingStepNode key={step.id} step={step} />
          ))}
        </div>
      )}
    </div>
  );
};
