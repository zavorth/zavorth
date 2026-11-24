import React, { useEffect, useMemo, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconMinus,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { SessionLiveSteps, SessionStepItem } from '../../../core/session/sessionSliceStore';

export interface LiveStepsBannerProps {
  readonly liveSteps: SessionLiveSteps | null;
  readonly onDismiss?: () => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(1, Math.floor(ms / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function StepStatusGlyph({ status }: { readonly status: SessionStepItem['status'] }) {
  if (status === 'completed') {
    return (
      <span className="w-3.5 h-3.5 rounded-full bg-zv-success-soft border border-zv-line-success flex items-center justify-center shrink-0">
        <IconCheck size={9} className="text-zv-success stroke-[2.5]" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span
        className="w-3.5 h-3.5 rounded-full border border-zv-primary/50 bg-zv-primary/10 flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-zv-primary animate-pulse" />
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="w-3.5 h-3.5 rounded-full bg-zv-danger-soft border border-zv-line-danger flex items-center justify-center shrink-0">
        <IconX size={9} className="text-zv-danger stroke-[2.5]" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span className="w-3.5 h-3.5 rounded-full border border-zv-line flex items-center justify-center shrink-0">
        <IconMinus size={9} className="text-zv-muted" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      className="inline-block w-3.5 h-3.5 rounded-full border border-zv-line-strong bg-transparent shrink-0"
      aria-hidden="true"
    />
  );
}

export const LiveStepsBanner: React.FC<LiveStepsBannerProps> = ({ liveSteps, onDismiss }) => {
  const t = useTranslator();
  const [expanded, setExpanded] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  const hasActiveStep = useMemo(
    () => Boolean(liveSteps?.steps.some((s) => s.status === 'in_progress')),
    [liveSteps],
  );

  // Tick elapsed duration every second only while at least one step is active.
  useEffect(() => {
    if (!liveSteps || liveSteps.completedAt !== null || !hasActiveStep) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveSteps, hasActiveStep]);

  // Auto-expand when a new active run starts.
  useEffect(() => {
    if (hasActiveStep) {
      setExpanded(true);
    }
  }, [liveSteps?.startedAt, hasActiveStep]);

  if (!liveSteps || liveSteps.steps.length === 0) return null;

  const { steps, summary, startedAt, completedAt } = liveSteps;
  const completedCount = steps.filter((s) => s.status === 'completed').length;
  const totalCount = steps.length;
  const isFinished = completedAt !== null;
  const elapsedMs = Math.max(0, (completedAt ?? now) - startedAt);
  const durationLabel = formatDuration(elapsedMs);
  const activeStep = steps.find((s) => s.status === 'in_progress') ?? null;

  return (
    <div
      className="mx-auto w-full max-w-3xl px-5 pt-2.5 pb-1 shrink-0 z-10"
      data-testid="live-steps-banner"
    >
      <div className="rounded-xl border border-zv-line bg-zv-raised/75 backdrop-blur-sm overflow-hidden transition-colors">
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer group"
            aria-expanded={expanded}
            title={t('chat.steps.toggleDetails')}
            data-testid="live-steps-toggle"
          >
            <span className="text-zv-muted group-hover:text-zv-primary transition-colors shrink-0">
              {expanded ? (
                <IconChevronDown size={14} aria-hidden="true" />
              ) : (
                <IconChevronRight size={14} aria-hidden="true" />
              )}
            </span>

            <span className="text-[12px] font-medium text-zv-primary truncate">
              {isFinished
                ? t('chat.steps.workedFor', { duration: durationLabel })
                : t('chat.steps.workingFor', { duration: durationLabel })}
            </span>

            <span className="text-[11.5px] text-zv-muted shrink-0">
              {t('chat.steps.progressCount', { completed: completedCount, total: totalCount })}
            </span>

            {!expanded && (activeStep || summary) && (
              <span className="text-[11.5px] text-zv-secondary truncate ml-1">
                {activeStep ? activeStep.title : summary}
              </span>
            )}
          </button>

          {isFinished && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
              aria-label={t('chat.steps.dismiss')}
              title={t('chat.steps.dismiss')}
              data-testid="live-steps-dismiss"
            >
              <IconX size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Segmented Progress Bar (zero inline styles) */}
        <div className="flex items-center gap-1 px-3 pb-2">
          {steps.map((step) => {
            const segmentTone =
              step.status === 'completed'
                ? 'bg-zv-success'
                : step.status === 'in_progress'
                  ? 'bg-zv-primary animate-pulse'
                  : step.status === 'failed'
                    ? 'bg-zv-danger'
                    : 'bg-zv-line';
            return (
              <div
                key={step.id}
                className={`flex-1 h-[2px] rounded-full transition-colors duration-300 ${segmentTone}`}
              />
            );
          })}
        </div>

        {/* Expanded Steps List */}
        {expanded && (
          <div className="px-3 pb-2.5 pt-0.5 flex flex-col gap-1.5 border-t border-zv-line/60">
            {steps.map((step) => (
              <div
                key={step.id}
                className="flex items-start gap-2 text-[12.5px] leading-snug pt-1"
                data-testid={`live-step-${step.status}`}
              >
                <div className="mt-[2px]">
                  <StepStatusGlyph status={step.status} />
                </div>
                <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2">
                  <span
                    className={
                      step.status === 'in_progress'
                        ? 'text-zv-primary font-medium'
                        : step.status === 'completed'
                          ? 'text-zv-secondary'
                          : step.status === 'failed'
                            ? 'text-zv-danger'
                            : 'text-zv-muted'
                    }
                  >
                    {step.title}
                  </span>
                  {step.detail && (
                    <span className="text-[11.5px] text-zv-muted truncate">
                      {step.detail}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {summary && (
              <p className="text-[11.5px] text-zv-muted pt-1 border-t border-zv-line/40 truncate">
                {summary}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
