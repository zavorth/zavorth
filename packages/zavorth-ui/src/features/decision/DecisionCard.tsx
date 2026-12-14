import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconClock,
  IconHelpCircle,
  IconInfoCircle,
  IconMessageReply,
  IconX,
} from '@tabler/icons-react';
import { localeDirection, useLocale, useTranslator } from '../../i18n';
import { approvalKeyAction } from './approvalKeys';

export type DecisionCardStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'uncertain'
  | 'cancelled';

export interface DecisionCardOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly isRecommended?: boolean;
  readonly style?: 'primary' | 'secondary' | 'success' | 'danger';
}

export interface DecisionCardQuestion {
  readonly id: string;
  readonly question: string;
  readonly isMultiSelect: boolean;
  readonly options: readonly DecisionCardOption[];
  readonly allowWriteIn: boolean;
  readonly writeInPlaceholder?: string;
}

export interface DecisionCardAnswerInput {
  readonly questionId: string;
  readonly selectedOptionIds: readonly string[];
  readonly writeInText?: string;
}

export interface DecisionCardAnsweredSummary {
  readonly questionId: string;
  readonly selectedOptionIds: readonly string[];
  readonly writeInText?: string;
}

export interface DecisionCardScopeOption {
  readonly id: string;
  readonly label: string;
}

/**
 * A question set is "custom" whenever the operator has to answer it before
 * the request can be decided: more than one question, free-text write-in,
 * multi-select, or any option set other than the canonical `approve`/`reject`
 * pair used by legacy binary approvals.
 */
export function hasCustomDecisionQuestions(
  questions: readonly DecisionCardQuestion[] | undefined,
): boolean {
  if (!questions || questions.length === 0) return false;
  if (questions.length > 1) return true;
  const first = questions[0]!;
  if (first.allowWriteIn || first.isMultiSelect) return true;
  if (first.options.length !== 2) return true;
  const ids = new Set(first.options.map((opt) => opt.id));
  return !(ids.has('approve') && ids.has('reject'));
}

export interface DecisionCardProps {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly badgeText?: string | undefined;
  readonly requesterLabel?: string | undefined;
  readonly approverLabel?: string | undefined;
  readonly scopeLabel?: string | undefined;
  readonly scopeOptions?: readonly DecisionCardScopeOption[] | undefined;
  readonly selectedScope?: string | undefined;
  readonly onScopeChange?: ((scopeId: string) => void) | undefined;
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical' | undefined;
  readonly codeBlock?: string | undefined;
  readonly status: DecisionCardStatus;
  readonly statusLabel: string;
  readonly busy?: boolean;
  readonly error?: string | null;
  readonly executionNotice?: string | null;
  readonly executionNoticeTone?: 'warning' | 'danger';
  readonly degradedNotice?: string | null;
  readonly questions?: readonly DecisionCardQuestion[] | undefined;
  readonly answeredSummary?: readonly DecisionCardAnsweredSummary[] | undefined;
  readonly approveLabel?: string;
  readonly rejectLabel?: string;
  readonly confirmLabel?: string;
  readonly deferLabel?: string;
  readonly feedbackLabel?: string;
  readonly feedbackPlaceholder?: string;
  readonly feedbackGuidanceLabel?: string;
  readonly approveHint?: string;
  readonly rejectHint?: string;
  readonly deferHint?: string;
  readonly feedbackHint?: string;
  readonly reconcileConfirmLabel?: string;
  readonly reconcileFailedLabel?: string;
  readonly ariaLabel?: string;
  readonly testIds?: {
    readonly card?: string;
    readonly status?: string;
    readonly actions?: string;
    readonly executionWarning?: string;
    readonly degraded?: string;
    readonly reconcileSucceeded?: string;
    readonly reconcileFailed?: string;
  };
  readonly onApprove?: () => void;
  readonly onReject?: () => void;
  readonly onDefer?: (() => void) | undefined;
  readonly onFeedback?: ((feedback: string) => void) | undefined;
  readonly onSubmitAnswers?: ((answers: readonly DecisionCardAnswerInput[]) => void) | undefined;
  readonly onReconcile?: ((outcome: 'succeeded' | 'failed') => void) | undefined;
  readonly collapsible?: boolean;
  readonly createdAt?: number | undefined;
  readonly queuePosition?: number | undefined;
  readonly queueCount?: number | undefined;
  readonly className?: string;
}

function getStatusTextClass(status: DecisionCardStatus): string {
  switch (status) {
    case 'approved':
    case 'completed':
      return 'text-zv-success';
    case 'uncertain':
      return 'text-zv-warning';
    case 'rejected':
    case 'failed':
      return 'text-zv-danger';
    case 'pending':
    case 'executing':
    case 'expired':
    case 'cancelled':
    default:
      return 'text-zv-muted';
  }
}

const PRIMARY_BTN_CLASS =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-zv-inverse-surface px-4 text-[12px] font-medium text-zv-inverse transition-all duration-150 hover:bg-zv-inverse-surface-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

const SECONDARY_BTN_CLASS =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-zv-hover/65 px-3.5 text-[12px] font-medium text-zv-primary transition-all duration-150 hover:bg-zv-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

const GHOST_BTN_CLASS =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-transparent px-3 text-[12px] font-medium text-zv-secondary transition-colors duration-150 hover:bg-zv-hover/60 hover:text-zv-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

export const DecisionCard: React.FC<DecisionCardProps> = ({
  id,
  title,
  description,
  badgeText,
  requesterLabel,
  approverLabel,
  scopeLabel,
  scopeOptions,
  selectedScope,
  onScopeChange,
  riskLevel,
  codeBlock,
  status,
  statusLabel,
  busy = false,
  error = null,
  executionNotice = null,
  executionNoticeTone = 'warning',
  degradedNotice = null,
  questions,
  answeredSummary,
  approveLabel,
  rejectLabel,
  confirmLabel,
  deferLabel,
  feedbackLabel,
  feedbackPlaceholder,
  feedbackGuidanceLabel,
  approveHint,
  rejectHint,
  deferHint,
  feedbackHint,
  reconcileConfirmLabel,
  reconcileFailedLabel,
  ariaLabel,
  testIds,
  onApprove,
  onReject,
  onDefer,
  onFeedback,
  onSubmitAnswers,
  onReconcile,
  collapsible = false,
  createdAt,
  queuePosition,
  queueCount,
  className = '',
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPending = status === 'pending';
  const isUncertain = status === 'uncertain';
  const isDecided =
    status === 'approved' ||
    status === 'rejected' ||
    status === 'cancelled' ||
    status === 'completed';
  const cardRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const previousStatusRef = useRef(status);
  const restoreDecisionFocusRef = useRef(false);

  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [selectedByQuestion, setSelectedByQuestion] = useState<Record<string, readonly string[]>>({});
  const [writeInOpenByQuestion, setWriteInOpenByQuestion] = useState<Record<string, boolean>>({});
  const [writeInByQuestion, setWriteInByQuestion] = useState<Record<string, string>>({});
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [stepDirection, setStepDirection] = useState<'forward' | 'back'>('forward');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => isDecided);
  const [waitStartedAt] = useState<number>(() => createdAt ?? Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - (createdAt ?? Date.now())) / 1000)),
  );

  useEffect(() => {
    if (!isPending) return;
    const origin = createdAt ?? waitStartedAt;
    const tick = (): void => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - origin) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [createdAt, isPending, waitStartedAt]);

  const formattedWaitElapsed = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    if (mins > 0) {
      return `${mins} min ${secs} s`;
    }
    return `${secs} s`;
  }, [elapsedSeconds]);

  const isPtLocale = locale.toLowerCase().startsWith('pt');

  useEffect(() => {
    setActiveStepIndex(0);
    setStepDirection('forward');
    setIsCollapsed(isDecided);
  }, [id, isDecided]);

  useEffect(() => {
    if (isDecided) {
      setIsCollapsed(true);
    }
  }, [isDecided]);

  useEffect(() => {
    if (previousStatusRef.current !== status) {
      previousStatusRef.current = status;
    }
    if (restoreDecisionFocusRef.current && !(isDecided && !isCollapsed)) {
      statusRef.current?.focus();
      restoreDecisionFocusRef.current = false;
    }
  }, [status, isDecided, isCollapsed]);

  const hasCustomQuestions = useMemo(() => hasCustomDecisionQuestions(questions), [questions]);
  const totalQuestions = questions?.length ?? 0;
  const isMultiStep = isPending && hasCustomQuestions && totalQuestions > 1;
  const safeStepIndex = totalQuestions > 0 ? Math.min(activeStepIndex, totalQuestions - 1) : 0;
  const currentQuestion = questions?.[safeStepIndex];

  const goToStep = (nextIndex: number): void => {
    const clamped = Math.max(0, Math.min(totalQuestions - 1, nextIndex));
    setStepDirection(clamped >= safeStepIndex ? 'forward' : 'back');
    setActiveStepIndex(clamped);
  };

  const isQuestionAnswered = (q: DecisionCardQuestion): boolean => {
    const selected = selectedByQuestion[q.id] ?? [];
    const writeIn = (writeInByQuestion[q.id] ?? '').trim();
    return selected.length > 0 || (q.allowWriteIn && writeIn.length > 0);
  };

  const answeredCount = useMemo(() => {
    if (!questions || questions.length === 0) return 0;
    return questions.filter((q) => {
      const selected = selectedByQuestion[q.id] ?? [];
      const writeIn = (writeInByQuestion[q.id] ?? '').trim();
      return selected.length > 0 || (q.allowWriteIn && writeIn.length > 0);
    }).length;
  }, [questions, selectedByQuestion, writeInByQuestion]);

  const canSubmitCustomAnswers = useMemo(() => {
    if (!questions || questions.length === 0) return false;
    return answeredCount === questions.length;
  }, [answeredCount, questions]);

  const markFocusForDecision = (): void => {
    restoreDecisionFocusRef.current = cardRef.current?.contains(document.activeElement) === true;
  };

  const toggleOption = (question: DecisionCardQuestion, optionId: string): void => {
    if (!isPending || busy) return;
    setSelectedByQuestion((prev) => {
      const current = prev[question.id] ?? [];
      if (question.isMultiSelect) {
        const exists = current.includes(optionId);
        return {
          ...prev,
          [question.id]: exists ? current.filter((item) => item !== optionId) : [...current, optionId],
        };
      }
      return {
        ...prev,
        [question.id]: current.includes(optionId) ? [] : [optionId],
      };
    });
    if (!question.isMultiSelect) {
      setWriteInOpenByQuestion((prev) => ({ ...prev, [question.id]: false }));
      if (isMultiStep && safeStepIndex < totalQuestions - 1) {
        goToStep(safeStepIndex + 1);
      }
    }
  };

  const openWriteInOption = (question: DecisionCardQuestion): void => {
    if (!isPending || busy) return;
    setWriteInOpenByQuestion((prev) => ({ ...prev, [question.id]: true }));
    if (!question.isMultiSelect) {
      setSelectedByQuestion((prev) => ({ ...prev, [question.id]: [] }));
    }
  };

  const handleSubmitQuestions = (): void => {
    if (!questions || !onSubmitAnswers || !canSubmitCustomAnswers || busy) return;
    markFocusForDecision();
    const payload: DecisionCardAnswerInput[] = questions.map((q) => {
      const writeIn = (writeInByQuestion[q.id] ?? '').trim();
      return {
        questionId: q.id,
        selectedOptionIds: selectedByQuestion[q.id] ?? [],
        ...(writeIn ? { writeInText: writeIn } : {}),
      };
    });
    onSubmitAnswers(payload);
  };

  const handleSendFeedback = (): void => {
    const trimmed = feedbackText.trim();
    if (!trimmed || !onFeedback) return;
    markFocusForDecision();
    onFeedback(trimmed);
    setIsFeedbackOpen(false);
    setFeedbackText('');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (!isPending || busy) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Plain approve/reject card (no custom questions): Enter/Esc decide.
    if (!hasCustomQuestions || !currentQuestion) {
      const action = approvalKeyAction({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        repeat: event.repeat,
        isComposing: event.nativeEvent.isComposing,
        targetIsButton: Boolean(target?.closest('button')),
      });
      if (action === 'approve' && onApprove) {
        event.preventDefault();
        markFocusForDecision();
        onApprove();
        return;
      }
      if (action === 'reject' && onReject) {
        event.preventDefault();
        markFocusForDecision();
        onReject();
        return;
      }
      return;
    }

    if (isMultiStep && event.key === 'ArrowLeft' && safeStepIndex > 0) {
      event.preventDefault();
      goToStep(safeStepIndex - 1);
      return;
    }
    if (isMultiStep && event.key === 'ArrowRight' && safeStepIndex < totalQuestions - 1) {
      event.preventDefault();
      goToStep(safeStepIndex + 1);
      return;
    }

    if (event.key === 'Enter' && !target?.closest('button')) {
      if (isMultiStep && safeStepIndex < totalQuestions - 1 && isQuestionAnswered(currentQuestion)) {
        event.preventDefault();
        goToStep(safeStepIndex + 1);
        return;
      }
      if (canSubmitCustomAnswers) {
        event.preventDefault();
        handleSubmitQuestions();
        return;
      }
    }

    const letterMatch = /^[a-z]$/i.exec(event.key);
    if (letterMatch) {
      const idx = event.key.toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx < currentQuestion.options.length) {
        event.preventDefault();
        toggleOption(currentQuestion, currentQuestion.options[idx]!.id);
        return;
      }
      if (currentQuestion.allowWriteIn && idx === currentQuestion.options.length) {
        event.preventDefault();
        openWriteInOption(currentQuestion);
        return;
      }
    }

    if (/^[1-9]$/.test(event.key)) {
      const idx = Number(event.key) - 1;
      if (idx < currentQuestion.options.length) {
        event.preventDefault();
        toggleOption(currentQuestion, currentQuestion.options[idx]!.id);
      } else if (currentQuestion.allowWriteIn && idx === currentQuestion.options.length) {
        event.preventDefault();
        openWriteInOption(currentQuestion);
      }
    }
  };

  const isDiffBlock = useMemo(() => {
    if (!codeBlock) return false;
    return codeBlock.split('\n').some(
      (line) =>
        (line.startsWith('+') && !line.startsWith('+++')) ||
        (line.startsWith('-') && !line.startsWith('---')) ||
        line.startsWith('@@'),
    );
  }, [codeBlock]);

  const renderCodeLines = (rawText: string) =>
    rawText.split('\n').map((line, idx) => {
      let lineStyle = 'text-zv-primary';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        lineStyle = 'text-zv-success bg-zv-success-soft/45 px-1.5 rounded';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        lineStyle = 'text-zv-danger bg-zv-danger-soft/45 px-1.5 rounded';
      } else if (line.startsWith('@@')) {
        lineStyle = 'text-zv-muted';
      }
      return (
        <div key={idx} className={`leading-relaxed ${lineStyle}`}>
          {line || ' '}
        </div>
      );
    });

  const showRightStatus = !isPending || (!isMultiStep && riskLevel !== 'high' && riskLevel !== 'critical');

  if (!isPending && answeredSummary && answeredSummary.length > 0 && !executionNotice && !error && !isUncertain && !codeBlock) {
    const compactAnswers = answeredSummary
      .map((ans) => {
        const q = questions?.find((item) => item.id === ans.questionId);
        const labels = ans.selectedOptionIds.map((optId) => {
          if (!hasCustomQuestions) {
            if (optId === 'approve') return approveLabel ?? t('action.approve');
            if (optId === 'reject') return rejectLabel ?? t('action.deny');
          }
          return q?.options.find((o) => o.id === optId)?.label ?? optId;
        });
        const parts = [...labels, ...(ans.writeInText ? [ans.writeInText] : [])];
        return parts.join(', ');
      })
      .filter(Boolean);

    return (
      <section
        ref={cardRef}
        dir={localeDirection(locale)}
        aria-label={ariaLabel ?? title}
        data-testid={testIds?.card ?? `decision-card-${id}`}
        className={`flex items-start gap-2 rounded-xl bg-zv-sunken/50 px-3 py-2 text-[12px] text-zv-secondary ${className}`}
      >
        <IconCheck size={13} stroke={2} aria-hidden="true" className="mt-0.5 shrink-0 text-zv-muted" />
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-medium text-zv-primary [overflow-wrap:anywhere]">{title}</span>
          {compactAnswers.length > 0 ? (
            <span className="text-zv-muted [overflow-wrap:anywhere]">
              {compactAnswers.join(' · ')}
            </span>
          ) : null}
        </div>
        <span
          ref={statusRef}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={-1}
          data-testid={testIds?.status ?? `decision-status-${id}`}
          className="sr-only"
        >
          {statusLabel}
        </span>
      </section>
    );
  }

  if (isDecided && isCollapsed) {
    const isApprovedTone = status === 'approved' || status === 'completed';
    const isRejectedTone = status === 'rejected';
    const iconBadgeClass = isApprovedTone
      ? 'bg-zv-success-soft text-zv-success border-zv-line-subtle'
      : isRejectedTone
        ? 'bg-zv-danger-soft text-zv-danger border-zv-line-subtle'
        : 'bg-zv-sunken text-zv-muted border-zv-line-subtle';

    return (
      <div className={`w-full max-w-[540px] ${className}`}>
        <section
          ref={cardRef}
          dir={localeDirection(locale)}
          aria-label={ariaLabel ?? title}
          data-testid={testIds?.card ?? `decision-card-${id}`}
          data-folded="true"
          className="group flex items-center justify-between gap-3 rounded-xl border border-zv-line/80 bg-zv-raised px-3 py-2 shadow-zv-sm transition-all duration-150 hover:border-zv-line-strong hover:bg-zv-surface"
        >
          <button
            type="button"
            data-testid={`decision-unfold-${id}`}
            onClick={() => setIsCollapsed(false)}
            aria-expanded="false"
            aria-label={`${statusLabel}: ${title}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            <span
              aria-hidden="true"
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${iconBadgeClass}`}
            >
              {isApprovedTone ? (
                <IconCheck size={11} stroke={2.4} />
              ) : isRejectedTone ? (
                <IconX size={11} stroke={2.4} />
              ) : (
                <IconClock size={11} stroke={2.1} />
              )}
            </span>
            <span className="truncate text-[12.5px] font-medium text-zv-primary">
              {title}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <span
              ref={statusRef}
              role="status"
              aria-live="polite"
              aria-atomic="true"
              tabIndex={-1}
              data-testid={testIds?.status ?? `decision-status-${id}`}
              className={`rounded-full border border-zv-line-subtle bg-zv-sunken px-2 py-0.5 text-[10.5px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] ${getStatusTextClass(status)}`}
            >
              {statusLabel}
            </span>
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              aria-hidden="true"
              tabIndex={-1}
              className="text-zv-muted transition-transform duration-150 group-hover:text-zv-primary cursor-pointer"
            >
              <IconChevronDown size={14} stroke={1.8} />
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={`w-full max-w-[540px] ${className}`}>
    <section
      ref={cardRef}
      dir={localeDirection(locale)}
      aria-label={ariaLabel ?? title}
      aria-busy={busy}
      data-testid={testIds?.card ?? `decision-card-${id}`}
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-2 rounded-2xl border border-zv-line/70 bg-zv-surface/95 px-3.5 py-3 text-[12.5px] text-zv-primary shadow-zv-sm transition-all duration-200 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150"
    >
      {/* Header: Compact ? icon with blue dot + title + collapsible chevron / dismiss */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {isPending ? (
            <span
              aria-hidden="true"
              className="relative mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center text-zv-secondary"
            >
              <IconHelpCircle size={15} stroke={1.7} />
              <span className="absolute top-0 right-0 h-1.5 w-1.5 rounded-full bg-zv-accent-solid motion-safe:animate-pulse" />
            </span>
          ) : null}

          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <h4
                className={`m-0 min-w-0 break-words [overflow-wrap:anywhere] text-[13px] font-semibold tracking-tight leading-snug text-zv-primary ${
                  isCollapsed ? 'truncate' : ''
                }`}
              >
                {title}
              </h4>
              {badgeText && !isCollapsed ? (
                <span className="font-mono text-[11px] text-zv-muted">
                  {badgeText}
                </span>
              ) : null}
            </div>
            {description && !isCollapsed ? (
              <p className="m-0 text-[12px] leading-relaxed text-zv-muted [overflow-wrap:anywhere]">
                {description}
              </p>
            ) : null}
          </div>
        </div>

        {/* Right: Queue badge + Multi-question stepper + Collapse (⌄) + Dismiss (×) */}
        <div className="flex shrink-0 items-center gap-1">
          {isPending && queueCount && queueCount > 1 ? (
            <span
              data-testid={`decision-queue-${id}`}
              className="mr-1 rounded-md bg-zv-sunken/80 px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-zv-muted"
            >
              {queuePosition ?? 1}/{queueCount}
            </span>
          ) : null}
          {isMultiStep && !isCollapsed ? (
            <div
              className="inline-flex shrink-0 items-center gap-0.5 mr-1"
              data-testid={`decision-stepper-${id}`}
            >
              <button
                type="button"
                disabled={safeStepIndex === 0 || busy}
                onClick={() => goToStep(safeStepIndex - 1)}
                aria-label={t('action.back')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
              >
                <IconChevronLeft size={14} stroke={1.8} />
              </button>
              <span className="min-w-[26px] text-center font-mono text-[11px] tabular-nums text-zv-muted">
                {safeStepIndex + 1}/{totalQuestions}
              </span>
              <button
                type="button"
                disabled={safeStepIndex >= totalQuestions - 1 || busy}
                onClick={() => goToStep(safeStepIndex + 1)}
                aria-label={t('action.forward')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
              >
                <IconChevronRight size={14} stroke={1.8} />
              </button>
            </div>
          ) : !isPending && showRightStatus ? (
            <span
              ref={statusRef}
              role="status"
              aria-live="polite"
              aria-atomic="true"
              tabIndex={-1}
              data-testid={testIds?.status ?? `decision-status-${id}`}
              className={`shrink-0 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] ${getStatusTextClass(status)}`}
            >
              {statusLabel}
            </span>
          ) : null}

          {isPending && collapsible ? (
            <>
              <button
                type="button"
                onClick={() => setIsCollapsed((prev) => !prev)}
                data-testid={`decision-collapse-${id}`}
                aria-label={isCollapsed ? t('action.expandResponse') : t('action.collapseResponse')}
                title={isCollapsed ? t('action.expandResponse') : t('action.collapseResponse')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              >
                {isCollapsed ? <IconChevronUp size={14} stroke={1.8} /> : <IconChevronDown size={14} stroke={1.8} />}
              </button>
              {onReject ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    markFocusForDecision();
                    onReject();
                  }}
                  aria-label={rejectLabel ?? t('action.deny')}
                  title={rejectLabel ?? t('action.deny')}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary disabled:opacity-35 cursor-pointer"
                >
                  <IconX size={13} stroke={1.8} />
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {!isCollapsed ? (
      <>

      {/* Stepped Question Pills / Progress Bar (clickable steps) */}
      {isMultiStep ? (
        <div className="flex items-center gap-1.5" role="tablist" aria-label={title}>
          {questions!.map((q, idx) => {
            const answered = isQuestionAnswered(q);
            const active = idx === safeStepIndex;
            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => goToStep(idx)}
                className={`h-[3px] flex-1 rounded-full transition-all duration-200 cursor-pointer ${
                  active
                    ? 'bg-zv-primary'
                    : answered
                      ? 'bg-zv-secondary/70 hover:bg-zv-secondary'
                      : 'bg-zv-line/60 hover:bg-zv-line-strong'
                }`}
              />
            );
          })}
        </div>
      ) : null}

      {/* Metadata (scope / requester) */}
      {scopeLabel || requesterLabel ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zv-muted">
          {scopeLabel ? (
            <span className="font-mono [overflow-wrap:anywhere]">{scopeLabel}</span>
          ) : null}
          {requesterLabel ? (
            <span className="inline-flex items-center gap-1">
              <span>{requesterLabel}</span>
              {approverLabel ? (
                <>
                  <span aria-hidden="true" className="inline-block rtl:rotate-180">→</span>
                  <span>{approverLabel}</span>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Command / Diff block */}
      {codeBlock ? (
        <div className="overflow-x-auto rounded-xl bg-zv-sunken/75 px-3 py-2 font-mono text-[11.5px] select-text">
          {isDiffBlock ? (
            renderCodeLines(codeBlock)
          ) : (
            <div className="flex items-start gap-2">
              <span aria-hidden="true" className="select-none text-zv-muted">$</span>
              <div className="min-w-0 flex-1 whitespace-pre-wrap break-all leading-relaxed text-zv-primary">
                {codeBlock}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* OpenCode-style Option List with Radio/Checkbox Marks + Right Keycaps */}
      {isPending && hasCustomQuestions && currentQuestion ? (
        <div
          key={currentQuestion.id}
          className={`flex flex-col gap-0.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 ${
            stepDirection === 'forward' ? 'motion-safe:slide-in-from-right-2' : 'motion-safe:slide-in-from-left-2'
          }`}
        >
          {(isMultiStep || currentQuestion.question.trim() !== title.trim()) ? (
            <div className="pb-1 text-[12.5px] font-medium text-zv-primary [overflow-wrap:anywhere]">
              {currentQuestion.question}
            </div>
          ) : null}

          {currentQuestion.options.map((opt, idx) => {
            const selectedIds = selectedByQuestion[currentQuestion.id] ?? [];
            const isSelected = selectedIds.includes(opt.id);
            const letterKey = String.fromCharCode(65 + idx);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                aria-pressed={isSelected}
                aria-keyshortcuts={`${letterKey} ${idx + 1}`}
                onClick={() => toggleOption(currentQuestion, opt.id)}
                className={`group flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-start transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                  isSelected
                    ? 'bg-zv-hover/90 text-zv-primary ring-1 ring-zv-line-strong/70'
                    : 'bg-transparent text-zv-secondary hover:bg-zv-hover/55 hover:text-zv-primary'
                }`}
              >
                <kbd
                  aria-hidden="true"
                  data-testid={`decision-option-keycap-${letterKey}`}
                  className={`mt-0.5 inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md font-sans text-[11px] font-semibold transition-all duration-150 ${
                    isSelected
                      ? 'bg-zv-inverse-surface text-zv-inverse shadow-xs'
                      : 'bg-zv-sunken/90 text-zv-secondary group-hover:bg-zv-canvas group-hover:text-zv-primary'
                  }`}
                >
                  {isSelected && currentQuestion.isMultiSelect ? <IconCheck size={12} stroke={2.5} /> : letterKey}
                </kbd>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-1.5 text-[13px] font-medium leading-snug [overflow-wrap:anywhere]">
                    <span>{opt.label}</span>
                    {opt.isRecommended ? (
                      <span className="text-[11px] font-normal text-zv-muted">
                        · {t('composer.permission.recommended')}
                      </span>
                    ) : null}
                  </span>
                  {opt.description ? (
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-zv-muted [overflow-wrap:anywhere]">
                      {opt.description}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}

          {/* Option N: Custom write-in */}
          {currentQuestion.allowWriteIn ? (
            writeInOpenByQuestion[currentQuestion.id] ? (
              <div className="flex items-start gap-3 rounded-xl bg-zv-sunken/75 px-2.5 py-2 ring-1 ring-zv-line-strong/70 transition-all duration-150">
                <kbd
                  aria-hidden="true"
                  className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-zv-inverse-surface font-mono text-[11px] font-semibold text-zv-inverse"
                >
                  {String.fromCharCode(65 + currentQuestion.options.length)}
                </kbd>
                <textarea
                  rows={1}
                  autoFocus
                  aria-label={currentQuestion.question}
                  disabled={busy}
                  value={writeInByQuestion[currentQuestion.id] ?? ''}
                  onChange={(e) =>
                    setWriteInByQuestion((prev) => ({
                      ...prev,
                      [currentQuestion.id]: e.target.value,
                    }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (isMultiStep && safeStepIndex < totalQuestions - 1 && isQuestionAnswered(currentQuestion)) {
                        goToStep(safeStepIndex + 1);
                      } else if (canSubmitCustomAnswers) {
                        handleSubmitQuestions();
                      }
                    }
                  }}
                  placeholder={
                    currentQuestion.writeInPlaceholder ??
                    feedbackPlaceholder ??
                    t('approval.guidancePlaceholder')
                  }
                  className="min-h-5 max-h-28 w-full resize-none bg-transparent text-[12.5px] leading-relaxed text-zv-primary placeholder:text-zv-muted focus:outline-none"
                />
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                aria-keyshortcuts={`${String.fromCharCode(65 + currentQuestion.options.length)} ${currentQuestion.options.length + 1}`}
                onClick={() => openWriteInOption(currentQuestion)}
                className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start text-zv-muted transition-colors duration-150 hover:bg-zv-hover/55 hover:text-zv-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              >
                <kbd
                  aria-hidden="true"
                  className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-zv-sunken/90 font-sans text-[11px] font-semibold text-zv-muted group-hover:bg-zv-canvas group-hover:text-zv-primary"
                >
                  {String.fromCharCode(65 + currentQuestion.options.length)}
                </kbd>
                <span className="min-w-0 flex-1 text-[12.5px] [overflow-wrap:anywhere]">
                  {currentQuestion.writeInPlaceholder ??
                    feedbackPlaceholder ??
                    t('approval.adjustInstructions')}
                </span>
              </button>
            )
          ) : null}
        </div>
      ) : null}

      {/* Answered summary after decision */}
      {!isPending && answeredSummary && answeredSummary.length > 0 ? (
        <div className="flex flex-col gap-1 border-l-2 border-zv-line pl-2.5 text-[12px] text-zv-secondary">
          {answeredSummary.map((ans) => {
            const q = questions?.find((item) => item.id === ans.questionId);
            const labels = ans.selectedOptionIds.map((optId) => {
              if (!hasCustomQuestions) {
                if (optId === 'approve') return approveLabel ?? t('action.approve');
                if (optId === 'reject') return rejectLabel ?? t('action.deny');
              }
              return q?.options.find((o) => o.id === optId)?.label ?? optId;
            });
            return (
              <div key={ans.questionId} className="flex flex-wrap items-baseline gap-1.5 [overflow-wrap:anywhere]">
                {labels.length > 0 ? <span className="font-medium text-zv-primary">{labels.join(', ')}</span> : null}
                {ans.writeInText ? (
                  <span className="text-zv-secondary">“{ans.writeInText}”</span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Inline feedback composer (binary cards with onFeedback) */}
      {isPending && isFeedbackOpen && onFeedback ? (
        <div className="flex items-start gap-2 rounded-xl bg-zv-sunken/80 px-3 py-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {feedbackGuidanceLabel ? (
              <label htmlFor={`feedback-${id}`} className="text-[11px] font-medium text-zv-secondary">
                {feedbackGuidanceLabel}
              </label>
            ) : null}
            <textarea
              id={`feedback-${id}`}
              rows={2}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && feedbackText.trim() && !busy) {
                  e.preventDefault();
                  handleSendFeedback();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsFeedbackOpen(false);
                }
              }}
              aria-label={feedbackGuidanceLabel ?? feedbackPlaceholder ?? t('approval.guidancePlaceholder')}
              placeholder={feedbackPlaceholder ?? t('approval.guidancePlaceholder')}
              className="w-full resize-none bg-transparent text-[12px] leading-relaxed text-zv-primary placeholder:text-zv-muted focus:outline-none"
              autoFocus
            />
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              className={PRIMARY_BTN_CLASS}
              disabled={!feedbackText.trim() || busy}
              onClick={handleSendFeedback}
            >
              {t('approval.sendInstructions')}
            </button>
            <button
              type="button"
              className={GHOST_BTN_CLASS}
              onClick={() => setIsFeedbackOpen(false)}
            >
              {t('action.cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {/* Concise notices */}
      {executionNotice ? (
        <div
          role="status"
          data-testid={testIds?.executionWarning ?? `decision-execution-warning-${id}`}
          className={`border-l-2 pl-2.5 text-[11.5px] leading-relaxed [overflow-wrap:anywhere] ${
            executionNoticeTone === 'danger'
              ? 'border-zv-line-danger text-zv-danger'
              : 'border-zv-line-warning text-zv-secondary'
          }`}
        >
          {executionNotice}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-zv-danger"
        >
          <IconAlertCircle size={13} stroke={2} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {t('conversations.errorPrefix')} {error}
          </span>
        </div>
      ) : null}

      {degradedNotice ? (
        <div
          role="status"
          data-testid={testIds?.degraded ?? `decision-degraded-${id}`}
          className="flex items-start gap-1.5 text-[11px] leading-relaxed text-zv-secondary"
        >
          <IconInfoCircle size={13} stroke={2} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{degradedNotice}</span>
        </div>
      ) : null}

      {/* Clean Footer: Clearly clickable reply chip + Scope selector on left, Primary actions on right */}
      {isPending && !isFeedbackOpen ? (
        <div
          data-testid={testIds?.actions ?? `decision-actions-${id}`}
          className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {!hasCustomQuestions && scopeOptions && scopeOptions.length > 1 && onScopeChange ? (
              <div
                role="radiogroup"
                aria-label={scopeLabel ?? t('approval.actionTitle')}
                className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/60 p-0.5"
              >
                {scopeOptions.map((opt) => {
                  const active = selectedScope === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={busy}
                      onClick={() => onScopeChange(opt.id)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                        active
                          ? 'bg-zv-hover text-zv-primary'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {!hasCustomQuestions && onFeedback ? (
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-zv-line/60 bg-zv-sunken/40 px-2.5 text-[11.5px] font-medium text-zv-secondary transition-colors duration-150 hover:border-zv-line-strong hover:bg-zv-hover/65 hover:text-zv-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-35"
                disabled={busy}
                title={feedbackHint}
                onClick={() => setIsFeedbackOpen(true)}
              >
                <IconMessageReply size={12} stroke={1.8} aria-hidden="true" />
                <span>{feedbackLabel ?? t('approval.adjustInstructions')}</span>
              </button>
            ) : null}

            {!hasCustomQuestions && onDefer ? (
              <button
                type="button"
                className={GHOST_BTN_CLASS}
                disabled={busy}
                title={deferHint}
                onClick={() => {
                  markFocusForDecision();
                  onDefer();
                }}
              >
                {deferLabel ?? t('approval.postpone')}
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {hasCustomQuestions && onSubmitAnswers ? (
              <>
                {onReject ? (
                  <button
                    type="button"
                    className={GHOST_BTN_CLASS}
                    disabled={busy}
                    title={rejectHint}
                    onClick={() => {
                      markFocusForDecision();
                      onReject();
                    }}
                  >
                    {rejectLabel ?? t('action.deny')}
                  </button>
                ) : null}
                {isMultiStep && safeStepIndex < totalQuestions - 1 && !canSubmitCustomAnswers ? (
                  <button
                    type="button"
                    className={PRIMARY_BTN_CLASS}
                    disabled={!currentQuestion || !isQuestionAnswered(currentQuestion) || busy}
                    onClick={() => goToStep(safeStepIndex + 1)}
                  >
                    <span>{t('action.forward')}</span>
                    <IconChevronRight size={13} stroke={2} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className={PRIMARY_BTN_CLASS}
                    disabled={!canSubmitCustomAnswers || busy}
                    aria-keyshortcuts={totalQuestions === 1 ? 'Enter' : undefined}
                    onClick={handleSubmitQuestions}
                  >
                    {confirmLabel ?? t('action.confirm')}
                    <span aria-hidden="true" className="text-[10px] opacity-60">
                      ⏎
                    </span>
                  </button>
                )}
              </>
            ) : (
              <>
                {onApprove ? (
                  <button
                    type="button"
                    className={PRIMARY_BTN_CLASS}
                    disabled={busy}
                    title={approveHint}
                    onClick={() => {
                      markFocusForDecision();
                      onApprove();
                    }}
                  >
                    {approveLabel ?? t('action.approve')}
                  </button>
                ) : null}
                {onReject ? (
                  <button
                    type="button"
                    className={SECONDARY_BTN_CLASS}
                    disabled={busy}
                    title={rejectHint}
                    onClick={() => {
                      markFocusForDecision();
                      onReject();
                    }}
                  >
                    {rejectLabel ?? t('action.deny')}
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {isUncertain && onReconcile ? (
        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
          <button
            type="button"
            className={PRIMARY_BTN_CLASS}
            disabled={busy}
            data-testid={testIds?.reconcileSucceeded ?? `decision-reconcile-succeeded-${id}`}
            onClick={() => {
              markFocusForDecision();
              onReconcile('succeeded');
            }}
          >
            {reconcileConfirmLabel ?? t('action.confirm')}
          </button>
          <button
            type="button"
            className={SECONDARY_BTN_CLASS}
            disabled={busy}
            data-testid={testIds?.reconcileFailed ?? `decision-reconcile-failed-${id}`}
            onClick={() => {
              markFocusForDecision();
              onReconcile('failed');
            }}
          >
            {reconcileFailedLabel ?? t('action.deny')}
          </button>
        </div>
      ) : null}
      </>
      ) : null}
    </section>
    {isPending && !isCollapsed ? (
      <div
        data-testid={`decision-wait-timer-${id}`}
        className="mt-2 flex items-center gap-2 pl-1 text-[12px] text-zv-muted"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-zv-warning-solid motion-safe:animate-pulse" aria-hidden="true" />
        <span className="text-zv-secondary">
          {isPtLocale ? 'Aguardando sua resposta' : 'Waiting for your reply'}
        </span>
        <span className="font-mono text-[11.5px] tabular-nums text-zv-muted">
          {formattedWaitElapsed}
        </span>
      </div>
    ) : null}
    </div>
  );
};
