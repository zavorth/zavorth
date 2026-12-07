import React, { useEffect, useState } from 'react';
import { IconCheck, IconChevronRight, IconMinus, IconX } from '@tabler/icons-react';
import { ReasoningWheelIcon } from './ReasoningWheelIcon';
import { useTranslator } from '@zavorth/ui';
import { ThinkingStepNode, ThinkingStep } from './ThinkingStepNode';
import { extractStableReasoningSummary, summarizeActivitySteps } from './thinkingSummary';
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

  // During streaming, only show the first line of the latest completed paragraph
  const stableReasoningSummary = !isCompleted && thinkingText
    ? extractStableReasoningSummary(thinkingText)
    : '';

  const activitySummary = steps.length > 0 ? summarizeActivitySteps(steps) : '';

  const activeLabel = activeStatusText ?? t('chat.thinking.active');

  const thinkingLabel =
    typeof elapsedSeconds === 'number' && elapsedSeconds > 0
      ? `Thought for ${elapsedSeconds}s`
      : isCompleted
        ? t('chat.bubble.thinking')
        : stableReasoningSummary || t('chat.bubble.thinking');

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
            className="flex items-center gap-1.5 py-0.5 text-[12px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer border-none bg-transparent p-0"
            aria-expanded={isStepsOpen}
            title={t('chat.steps.toggleDetails')}
            data-testid="live-steps-toggle"
          >
            <span
              className={`inline-block w-2.5 h-2.5 rounded-full border shrink-0 transition-colors ${
                hasActiveLiveStep
                  ? 'border-zv-primary/70 bg-zv-primary/25 animate-pulse'
                  : 'border-zv-muted/60 bg-transparent'
              }`}
              aria-hidden="true"
            />
            <span>
              {t('chat.steps.progressCount', {
                completed: completedLiveCount,
                total: totalLiveCount,
              })}
            </span>
          </button>
        )}
      </div>

      {/* Inline Minimalist Live Steps List with fluid grid-rows + min-h-0 collapse */}
      {hasLiveSteps && liveSteps && (
        <div
          className={`grid transition-all duration-200 ease-out ${
            isStepsOpen
              ? 'grid-rows-[1fr] opacity-100 mt-1.5 mb-1'
              : 'grid-rows-[0fr] opacity-0 m-0 pointer-events-none'
          }`}
          aria-hidden={!isStepsOpen}
        >
          <div className="overflow-hidden min-h-0">
            <div className="flex flex-col gap-1.5 py-0.5 select-none" data-testid="live-steps-list">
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
        <div className="ml-3 pl-3 border-l border-zv-line/60 mt-0.5 flex flex-col gap-1">
          {steps.filter((s) => s.type === 'handoff').length >= 2 && (
            <div
              data-testid="parallel-orchestration-graph"
              className="flex flex-wrap items-center gap-1.5 py-1 text-[11px] text-zv-muted"
            >
              {steps
                .filter((s) => s.type === 'handoff')
                .map((worker, wIdx) => (
                  <React.Fragment key={`flow-${worker.id}`}>
                    {wIdx > 0 && (
                      <span className="text-zv-line-strong select-none" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectToolCall?.(worker)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                        worker.status === 'running'
                          ? 'border-zv-accent/50 bg-zv-accent-soft/30 text-zv-primary'
                          : 'border-zv-line/70 bg-zv-sunken/60 text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          worker.status === 'running'
                            ? 'bg-zv-accent-solid animate-pulse'
                            : 'bg-zv-success-solid'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="font-medium truncate max-w-[160px]">
                        {worker.delegateTarget ?? worker.shortName ?? worker.label}
                      </span>
                    </button>
                  </React.Fragment>
                ))}
            </div>
          )}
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
