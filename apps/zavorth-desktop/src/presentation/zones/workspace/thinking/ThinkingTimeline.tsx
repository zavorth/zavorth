import React, { useState } from 'react';
import { IconChevronRight } from '@tabler/icons-react';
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

  const thinkingLabel = isCompleted
    ? typeof elapsedSeconds === 'number' && elapsedSeconds > 0
      ? `Thought for ${elapsedSeconds}s`
      : t('chat.bubble.thinking')
    : stableReasoningSummary || activeLabel;

  return (
    <div className="flex flex-col gap-0.5 select-none text-[12px] py-0.5" data-testid="thinking-timeline">
      {/* Calm 1-line Trigger Row: quiet, borderless, rotating subtle chevron */}
      <button
        type="button"
        onClick={() => setIsThoughtOpen(!isThoughtOpen)}
        className="flex items-center gap-1.5 py-0.5 text-[12px] text-zv-muted hover:text-zv-secondary transition-colors cursor-pointer w-fit group border-none bg-transparent p-0 text-left"
        aria-expanded={isThoughtOpen}
      >
        <IconChevronRight
          size={12}
          stroke={1.6}
          className={`shrink-0 text-zv-muted group-hover:text-zv-secondary transition-transform duration-150 ${
            isThoughtOpen ? 'rotate-90 text-zv-secondary' : ''
          }`}
        />

        {!isCompleted && (
          <ReasoningWheelIcon
            isRunning={true}
            isPulse={isDharmaPulse}
            size={12}
            className="shrink-0"
          />
        )}

        <span
          className={`transition-colors truncate ${
            isCompleted
              ? 'text-zv-muted group-hover:text-zv-secondary'
              : 'thinking-shimmer font-medium text-zv-primary'
          }`}
        >
          {thinkingLabel}
        </span>

        {activitySummary && (
          <span className="text-[11px] text-zv-muted/70 font-normal truncate">
            · {activitySummary}
          </span>
        )}
      </button>

      {/* Thought Content Drawer */}
      {isThoughtOpen && thinkingText && (
        <div
          className="ml-3 pl-3 border-l border-zv-line/60 py-1 text-[11.5px] leading-relaxed text-zv-muted select-text max-w-xl whitespace-pre-wrap font-normal"
          data-testid="thinking-content-drawer"
        >
          {thinkingText}
        </div>
      )}

      {/* 1px Hairline Timeline Spine with Stepped Tool Executions */}
      {steps.length > 0 && (!isCompleted || isThoughtOpen) && (
        <div className="ml-3 pl-3 border-l border-zv-line/60 mt-0.5 flex flex-col gap-0.5">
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
