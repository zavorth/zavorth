import React, { useEffect, useState } from 'react';
import { IconCheck, IconChevronRight, IconCircleCheck, IconMinus, IconX } from '@tabler/icons-react';
import { ReasoningWheelIcon } from './ReasoningWheelIcon';
import { useTranslator } from '@zavorth/ui';
import { ThinkingStepNode, ThinkingStep } from './ThinkingStepNode';
import {
  resolveDynamicThinkingLabel,
  summarizeActivitySteps,
} from './thinkingSummary';
import type { SessionLiveSteps, SessionStepStatus } from '../../../../core/session/sessionSliceStore';

export interface ThinkingTimelineProps {
  readonly thinkingText?: string;
  readonly elapsedSeconds?: number;
  readonly isCompleted?: boolean;
  readonly activeStatusText?: string;
  readonly steps?: readonly ThinkingStep[];
  readonly liveSteps?: SessionLiveSteps | null;
  readonly isDharmaPulse?: boolean;
  readonly onInspectToolCall?: (step: ThinkingStep) => void;
}

function LiveStepGlyph({ status }: { readonly status: SessionStepStatus }) {
  if (status === 'completed') {
    return (
      <span className="live-step-completed-pop inline-flex w-3.5 h-3.5 rounded-full border border-zv-muted/40 items-center justify-center shrink-0 transition-all duration-300">
        <IconCheck size={9} className="text-zv-muted stroke-[2.2]" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span
        className="live-step-dots inline-grid grid-cols-2 gap-[1.5px] w-3.5 h-3.5 p-[2px] items-center justify-items-center shrink-0"
        aria-hidden="true"
      >
        <span className="w-[3px] h-[3px] rounded-full bg-zv-primary" />
        <span className="w-[3px] h-[3px] rounded-full bg-zv-primary" />
        <span className="w-[3px] h-[3px] rounded-full bg-zv-primary" />
        <span className="w-[3px] h-[3px] rounded-full bg-zv-primary" />
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex w-3.5 h-3.5 rounded-full border border-zv-line-danger items-center justify-center shrink-0">
        <IconX size={9} className="text-zv-danger stroke-[2.2]" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span className="inline-flex w-3.5 h-3.5 rounded-full border border-zv-line items-center justify-center shrink-0">
        <IconMinus size={9} className="text-zv-muted/60" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      className="inline-block w-3.5 h-3.5 rounded-full border border-zv-line-strong shrink-0"
      aria-hidden="true"
    />
  );
}

export const ThinkingTimeline: React.FC<ThinkingTimelineProps> = ({
  thinkingText = '',
  elapsedSeconds,
  isCompleted = true,
  activeStatusText,
  steps = [],
  liveSteps = null,
  isDharmaPulse = false,
  onInspectToolCall,
}) => {
  const t = useTranslator();
  const [isThoughtOpen, setIsThoughtOpen] = useState(false);
  const hasLiveSteps = Boolean(liveSteps && liveSteps.steps.length > 0);
  const hasActiveLiveStep = Boolean(liveSteps?.steps.some((s) => s.status === 'in_progress'));
  const [isStepsOpen, setIsStepsOpen] = useState(hasActiveLiveStep);

  useEffect(() => {
    if (hasActiveLiveStep) {
      setIsStepsOpen(true);
    }
  }, [hasActiveLiveStep, liveSteps?.startedAt]);

  const completedLiveCount = liveSteps
    ? liveSteps.steps.filter((s) => s.status === 'completed').length
    : 0;
  const totalLiveCount = liveSteps ? liveSteps.steps.length : 0;

  const activitySummary =
    steps.length > 0
      ? summarizeActivitySteps(steps, (count) => t('chat.thinking.stepsSummary', { count }))
      : '';

  const thinkingLabel = resolveDynamicThinkingLabel({
    isCompleted,
    liveSteps,
    steps,
    activeStatusText,
    thinkingText,
    elapsedSeconds,
    localizedActiveFallback: t('chat.thinking.active'),
    localizedCompletedLabel: t('chat.bubble.thinking'),
    formatElapsed: (value) => t('chat.thinking.elapsed', { value }),
  });

  const handleToggleThought = () => {
    const next = !isThoughtOpen;
    setIsThoughtOpen(next);
    if (next) setIsStepsOpen(false);
  };

  const handleToggleSteps = () => {
    const next = !isStepsOpen;
    setIsStepsOpen(next);
    if (next) setIsThoughtOpen(false);
  };

  const hasExpandableDetails = Boolean(thinkingText) || steps.length > 0;

  return (
    <div className="flex flex-col select-none text-[12px] py-0.5" data-testid="thinking-timeline">
      {/* Calm 1-line Trigger Row: quiet, borderless, rotating subtle chevron + inline steps button */}
      <div className="flex items-center gap-2.5 flex-wrap min-w-0">
        <button
          type="button"
          onClick={hasExpandableDetails ? handleToggleThought : undefined}
          disabled={!hasExpandableDetails}
          className={`flex items-center gap-1.5 py-0.5 text-[12px] text-zv-muted transition-colors min-w-0 max-w-full w-fit group border-none bg-transparent p-0 text-left ${
            hasExpandableDetails ? 'hover:text-zv-secondary cursor-pointer' : 'cursor-default'
          }`}
          aria-expanded={hasExpandableDetails ? isThoughtOpen : undefined}
          data-testid="thinking-toggle"
        >
          {hasExpandableDetails && (
            <IconChevronRight
              size={12}
              stroke={1.6}
              className={`shrink-0 text-zv-muted group-hover:text-zv-secondary transition-transform duration-150 ${
                isThoughtOpen ? 'rotate-90 text-zv-secondary' : ''
              }`}
            />
          )}

          <ReasoningWheelIcon
            isRunning={!isCompleted}
            isPulse={isDharmaPulse}
            size={14}
            className="shrink-0"
          />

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

        {hasLiveSteps && liveSteps && (
          <button
            type="button"
            onClick={handleToggleSteps}
            className="inline-flex items-center gap-1.5 py-0.5 text-[12px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer border-none bg-transparent p-0 group/steps"
            aria-expanded={isStepsOpen}
            title={t('chat.steps.toggleDetails')}
            data-testid="live-steps-toggle"
          >
            <IconChevronRight
              size={12}
              stroke={1.6}
              className={`shrink-0 text-zv-muted group-hover/steps:text-zv-primary transition-transform duration-150 ${
                isStepsOpen ? 'rotate-90 text-zv-secondary' : ''
              }`}
            />
            {totalLiveCount > 0 && completedLiveCount >= totalLiveCount ? (
              <IconCircleCheck
                size={13}
                stroke={1.8}
                className="shrink-0 text-zv-accent"
                aria-hidden="true"
              />
            ) : (
              <span
                className={`inline-block w-2.5 h-2.5 rounded-full border-2 shrink-0 transition-colors ${
                  hasActiveLiveStep
                    ? 'border-zv-primary/70 bg-zv-primary/25 animate-pulse'
                    : 'border-zv-muted/60 bg-transparent'
                }`}
                aria-hidden="true"
              />
            )}
            <span className="tabular-nums">
              {t('chat.steps.progressCount', {
                completed: completedLiveCount,
                total: totalLiveCount,
              })}
            </span>
          </button>
        )}
      </div>

      {/* Clean bordered checklist card matching refined minimal design */}
      {hasLiveSteps && liveSteps && (
        <div
          className={`grid transition-all duration-200 ease-out ${
            isStepsOpen
              ? 'grid-rows-[1fr] opacity-100 mt-2 mb-1.5'
              : 'grid-rows-[0fr] opacity-0 m-0 pointer-events-none'
          }`}
          aria-hidden={!isStepsOpen}
        >
          <div className="overflow-hidden min-h-0">
            <div
              className="rounded-xl border border-zv-line-subtle/85 bg-zv-raised/35 px-3.5 py-2.5 flex flex-col gap-2 select-none max-w-[640px]"
              data-testid="live-steps-list"
            >
              {liveSteps.steps.map((step) => (
                <div
                  key={step.id}
                  className="flex items-center gap-2 text-[12.5px] leading-snug transition-all duration-300 ease-out"
                  data-testid={`live-step-${step.status}`}
                >
                  <LiveStepGlyph status={step.status} />
                  <span
                    className={`transition-colors duration-300 ${
                      step.status === 'in_progress'
                        ? 'text-zv-primary font-medium'
                        : step.status === 'failed'
                          ? 'text-zv-danger'
                          : 'text-zv-muted'
                    }`}
                  >
                    {step.title}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Thought Content Drawer with fluid collapse */}
      {thinkingText && (
        <div
          className={`grid transition-all duration-200 ease-out ${
            isThoughtOpen
              ? 'grid-rows-[1fr] opacity-100 mt-1 mb-1'
              : 'grid-rows-[0fr] opacity-0 m-0 pointer-events-none'
          }`}
          aria-hidden={!isThoughtOpen}
        >
          <div className="overflow-hidden min-h-0">
            <div
              className="ml-3 pl-3 border-l border-zv-line/60 py-1 text-[11.5px] leading-relaxed text-zv-muted select-text max-w-xl whitespace-pre-wrap font-normal"
              data-testid="thinking-content-drawer"
            >
              {thinkingText}
            </div>
          </div>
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
