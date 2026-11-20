import React, { useState } from 'react';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { ReasoningWheelIcon } from './ReasoningWheelIcon';
import { useTranslator } from '@zavorth/ui';
import { ThinkingStepNode, ThinkingStep } from './ThinkingStepNode';
import { extractStableReasoningSummary, summarizeActivitySteps } from './thinkingSummary';

export interface ThinkingTimelineProps {
  readonly thinkingText?: string;
  readonly elapsedSeconds?: number;
  readonly isCompleted?: boolean;
  readonly activeStatusText?: string;
  readonly steps?: readonly ThinkingStep[];
  readonly isDharmaPulse?: boolean;
  readonly onInspectToolCall?: (step: ThinkingStep) => void;
}

export const ThinkingTimeline: React.FC<ThinkingTimelineProps> = ({
  thinkingText = '',
  elapsedSeconds,
  isCompleted = true,
  activeStatusText,
  steps = [],
  isDharmaPulse = false,
  onInspectToolCall,
}) => {
  const t = useTranslator();
  const [isThoughtOpen, setIsThoughtOpen] = useState(false);

  // During streaming, only show the first line of the latest completed paragraph
  const stableReasoningSummary = !isCompleted && thinkingText
    ? extractStableReasoningSummary(thinkingText)
    : '';

  const activitySummary = steps.length > 0 ? summarizeActivitySteps(steps) : '';

  const activeLabel = activeStatusText ?? t('chat.thinking.active');

  return (
    <div className="flex flex-col gap-1 select-none text-[12.5px] py-0.5" data-testid="thinking-timeline">
      {/* Trigger Row: Stepped Mechanical Gear + Shimmer Label + Timer */}
      <button
        type="button"
        onClick={() => setIsThoughtOpen(!isThoughtOpen)}
        className="flex items-center gap-2 py-0.5 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer w-fit group"
      >
        <ReasoningWheelIcon
          isRunning={!isCompleted}
          isPulse={isDharmaPulse}
          size={14}
        />

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`font-normal transition-colors ${
              isCompleted
                ? 'text-zv-secondary'
                : 'thinking-shimmer font-medium text-zv-primary'
            }`}
          >
            {isCompleted ? t('chat.thinking.elapsed', { value: elapsedSeconds ?? 0 }) : stableReasoningSummary || activeLabel}
          </span>
          {typeof elapsedSeconds === 'number' && (
            <span className="font-mono text-[11px] text-zv-disabled group-hover:text-zv-primary transition-colors">
              {elapsedSeconds}{t('common.seconds')}
            </span>
          )}
          {activitySummary && (
            <span className="text-[11px] text-zv-muted font-normal">
              · {activitySummary}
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
        <div
          className="ml-2 pl-3.5 border-l border-zv-line py-1 text-[11.5px] leading-relaxed text-zv-muted select-text max-w-xl whitespace-pre-wrap"
          data-testid="thinking-content-drawer"
        >
          {thinkingText}
        </div>
      )}

      {/* 1px Hairline Timeline Spine with Stepped Tool Executions */}
      {steps.length > 0 && (!isCompleted || isThoughtOpen) && (
        <div className="ml-2 pl-3.5 border-l border-zv-line mt-0.5 flex flex-col gap-0.5">
          {steps.map((step) => (
            <ThinkingStepNode
              key={step.id}
              step={step}
              onInspectToolCall={onInspectToolCall}
            />
          ))}
        </div>
      )}
    </div>
  );
};
