import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconCheck,
  IconInfoCircle,
} from '@tabler/icons-react';
import { localeDirection, useLocale, useTranslator } from '../../i18n';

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

/**
 * A question set is "custom" whenever the operator has to answer it before
 * the request can be decided: more than one question, free-text write-in,
 * multi-select, or any option set other than the canonical `approve`/`reject`
 * pair used by legacy binary approvals.
 *
 * Legacy binary approvals render the plain Approve/Reject footer and must be
 * decided through the binary approval facade, while custom question sets are
 * answered (or denied) through the decision answer API. Hosts use this helper
 * to keep both wirings aligned with the footer the card actually renders.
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

export interface DecisionCardScopeOption {
  readonly id: string;
  readonly label: string;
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
  readonly className?: string;
}

function getStatusDotClass(
  status: DecisionCardStatus,
  riskLevel?: 'low' | 'medium' | 'high' | 'critical',
): string {
  switch (status) {
    case 'pending':
      if (riskLevel === 'critical') return 'bg-[var(--zv-alias-danger-solid)] motion-safe:animate-pulse';
      if (riskLevel === 'high') return 'bg-[var(--zv-alias-warning-solid)] motion-safe:animate-pulse';
      return 'bg-[var(--zv-alias-accent-solid)] motion-safe:animate-pulse';
    case 'executing':
      return 'bg-[var(--zv-alias-info-solid)] motion-safe:animate-pulse';
    case 'approved':
    case 'completed':
      return 'bg-[var(--zv-alias-success-solid)]';
    case 'uncertain':
      return 'bg-[var(--zv-alias-warning-solid)]';
    case 'rejected':
    case 'failed':
      return 'bg-[var(--zv-alias-danger-solid)]';
    case 'expired':
    case 'cancelled':
    default:
      return 'bg-[var(--zv-alias-text-muted)]';
  }
}

const PRIMARY_BTN_CLASS =
  'inline-flex h-7 items-center justify-center gap-1.5 rounded-lg bg-zv-inverse-surface px-3 text-[12px] font-medium text-zv-inverse transition-all duration-150 hover:bg-zv-inverse-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

const SECONDARY_BTN_CLASS =
  'inline-flex h-7 items-center justify-center gap-1.5 rounded-lg bg-zv-hover/60 px-2.5 text-[12px] font-medium text-zv-secondary transition-colors duration-150 hover:bg-zv-hover hover:text-zv-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

const GHOST_BTN_CLASS =
  'inline-flex h-7 items-center justify-center gap-1.5 rounded-lg bg-transparent px-2 text-[12px] font-medium text-zv-secondary transition-colors duration-150 hover:bg-zv-hover hover:text-zv-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer whitespace-nowrap';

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
  className = '',
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPending = status === 'pending';
  const isUncertain = status === 'uncertain';
  const cardRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const previousStatusRef = useRef(status);
  const restoreDecisionFocusRef = useRef(false);

  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [selectedByQuestion, setSelectedByQuestion] = useState<Record<string, readonly string[]>>({});
  const [writeInOpenByQuestion, setWriteInOpenByQuestion] = useState<Record<string, boolean>>({});
  const [writeInByQuestion, setWriteInByQuestion] = useState<Record<string, string>>({});

  useEffect(() => {
    if (previousStatusRef.current !== status && restoreDecisionFocusRef.current) {
      statusRef.current?.focus();
      restoreDecisionFocusRef.current = false;
    }
    previousStatusRef.current = status;
  }, [status]);

  const hasCustomQuestions = useMemo(() => hasCustomDecisionQuestions(questions), [questions]);

  const canSubmitCustomAnswers = useMemo(() => {
    if (!questions || questions.length === 0) return false;
    return questions.every((q) => {
      const selected = selectedByQuestion[q.id] ?? [];
      const writeIn = (writeInByQuestion[q.id] ?? '').trim();
      return selected.length > 0 || (q.allowWriteIn && writeIn.length > 0);
    });
  }, [questions, selectedByQuestion, writeInByQuestion]);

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
    if (!isPending || busy || !hasCustomQuestions || !questions || questions.length !== 1) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const question = questions[0]!;
    if (event.key === 'Enter' && !target?.closest('button') && canSubmitCustomAnswers) {
      event.preventDefault();
      handleSubmitQuestions();
      return;
    }

    if (/^[1-9]$/.test(event.key)) {
      const idx = Number(event.key) - 1;
      if (idx < question.options.length) {
        event.preventDefault();
        toggleOption(question, question.options[idx]!.id);
      } else if (question.allowWriteIn && idx === question.options.length) {
        event.preventDefault();
        openWriteInOption(question);
      }
    }
  };

  const renderCodeLines = (rawText: string) =>
    rawText.split('\n').map((line, idx) => {
      let lineStyle = 'text-zv-secondary';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        lineStyle = 'text-zv-success bg-zv-success-soft/50 px-1 rounded';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        lineStyle = 'text-zv-danger bg-zv-danger-soft/50 px-1 rounded';
      } else if (line.startsWith('@@')) {
        lineStyle = 'text-zv-secondary opacity-70';
      }
      return (
        <div key={idx} className={`leading-relaxed ${lineStyle}`}>
          {line || ' '}
        </div>
      );
    });

  return (
    <section
      ref={cardRef}
      dir={localeDirection(locale)}
      aria-label={ariaLabel ?? title}
      aria-busy={busy}
      data-testid={testIds?.card ?? `decision-card-${id}`}
      onKeyDown={handleKeyDown}
      style={{ borderColor: 'var(--zv-alias-border-subtle)' }}
      className={`flex flex-col gap-2.5 rounded-2xl border bg-zv-raised/85 px-4 py-3.5 text-[12.5px] text-zv-primary shadow-zv-sm backdrop-blur-md transition-all duration-200 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 ${className}`}
    >
      {/* Header: Title + minimal status dot */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {badgeText ? (
            <span className="rounded-md bg-zv-sunken/90 px-1.5 py-0.5 font-mono text-[10.5px] text-zv-secondary">
              {badgeText}
            </span>
          ) : null}
          <h4 className="m-0 min-w-0 break-words [overflow-wrap:anywhere] text-[13.5px] font-medium leading-snug text-zv-primary">
            {title}
          </h4>
        </div>

        <span
          ref={statusRef}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={-1}
          data-testid={testIds?.status ?? `decision-status-${id}`}
          className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded text-[11px] font-medium text-zv-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--zv-alias-focus-ring)]"
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${getStatusDotClass(status, riskLevel)}`}
          />
          <span className="[overflow-wrap:anywhere]">{statusLabel}</span>
        </span>
      </div>

      {/* Subtitle / Scope — only while pending (no stale instructions after decision) */}
      {description || scopeLabel || requesterLabel ? (
        <div className="flex flex-col gap-0.5 text-[12px] leading-relaxed text-zv-secondary">
          {description ? <p className="m-0 [overflow-wrap:anywhere]">{description}</p> : null}
          {scopeLabel ? (
            <div className="font-mono text-[11px] text-zv-secondary [overflow-wrap:anywhere]">
              {scopeLabel}
            </div>
          ) : null}
          {requesterLabel ? (
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-zv-secondary">
              <span>{requesterLabel}</span>
              {approverLabel ? (
                <>
                  <span aria-hidden="true" className="inline-block rtl:rotate-180">→</span>
                  <span>{approverLabel}</span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Code / Diff block */}
      {codeBlock ? (
        <div className="overflow-x-auto rounded-xl bg-zv-sunken/85 px-3 py-2 font-mono text-[11.5px] select-text">
          {renderCodeLines(codeBlock)}
        </div>
      ) : null}

      {/* Numbered Options (Claude Desktop / Codex style: 1, 2, 3, 4 - Custom request) */}
      {isPending && hasCustomQuestions && questions ? (
        <div className="flex flex-col gap-3 pt-0.5">
          {questions.map((q, qIdx) => {
            const selectedIds = selectedByQuestion[q.id] ?? [];
            const writeInOpen = Boolean(writeInOpenByQuestion[q.id]);
            const writeInValue = writeInByQuestion[q.id] ?? '';
            const showPrompt = questions.length > 1 || q.question.trim() !== title.trim();
            const customOptionNumber = q.options.length + 1;

            return (
              <div
                key={q.id}
                className={`flex flex-col gap-1 ${
                  qIdx > 0 ? 'border-t border-zv-line-subtle/60 pt-2.5' : ''
                }`}
              >
                {showPrompt ? (
                  <div className="flex items-baseline gap-1.5 pb-0.5 text-[12px] font-medium text-zv-secondary [overflow-wrap:anywhere]">
                    {questions.length > 1 ? (
                      <span className="font-mono text-[10.5px] text-zv-muted shrink-0">
                        {qIdx + 1}/{questions.length}
                      </span>
                    ) : null}
                    <span>{q.question}</span>
                  </div>
                ) : null}

                {q.options.map((opt, idx) => {
                  const isSelected = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={isSelected}
                      aria-keyshortcuts={String(idx + 1)}
                      onClick={() => toggleOption(q, opt.id)}
                      className={`group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-start transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                        isSelected
                          ? 'bg-zv-hover text-zv-primary'
                          : 'bg-transparent text-zv-secondary hover:bg-zv-hover/65 hover:text-zv-primary'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-mono font-medium transition-all duration-150 ${
                          isSelected
                            ? 'bg-zv-inverse-surface text-zv-inverse'
                            : 'bg-zv-sunken/80 text-zv-secondary group-hover:text-zv-primary'
                        }`}
                      >
                        {q.isMultiSelect ? (isSelected ? <IconCheck size={11} stroke={2.5} /> : idx + 1) : idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium leading-snug [overflow-wrap:anywhere]">
                          {opt.label}
                          {opt.isRecommended ? (
                            <>
                              {' '}
                              <span className="text-[11px] font-normal text-zv-secondary">
                                ({t('composer.permission.recommended')})
                              </span>
                            </>
                          ) : null}
                        </span>
                        {opt.description ? (
                          <span className="mt-0.5 block text-[11.5px] leading-snug text-zv-secondary [overflow-wrap:anywhere]">
                            {opt.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}

                {/* Option N: Specific request — collapsed until chosen */}
                {q.allowWriteIn ? (
                  writeInOpen ? (
                    <div className="flex items-start gap-2.5 rounded-xl bg-zv-sunken/80 px-2.5 py-2 transition-all duration-150">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zv-inverse-surface text-[11px] font-mono font-medium text-zv-inverse"
                      >
                        {customOptionNumber}
                      </span>
                      <textarea
                        rows={1}
                        autoFocus
                        aria-label={q.question}
                        disabled={busy}
                        value={writeInValue}
                        onChange={(e) =>
                          setWriteInByQuestion((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && canSubmitCustomAnswers) {
                            e.preventDefault();
                            handleSubmitQuestions();
                          }
                        }}
                        placeholder={q.writeInPlaceholder ?? feedbackPlaceholder ?? t('approval.guidancePlaceholder')}
                        className="min-h-5 max-h-28 w-full resize-none bg-transparent text-[12.5px] leading-relaxed text-zv-primary placeholder:text-zv-secondary focus:outline-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      aria-keyshortcuts={String(customOptionNumber)}
                      onClick={() => openWriteInOption(q)}
                      className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-zv-secondary transition-all duration-150 hover:bg-zv-hover/65 hover:text-zv-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zv-sunken/80 text-[11px] font-mono font-medium text-zv-secondary group-hover:text-zv-primary"
                      >
                        {customOptionNumber}
                      </span>
                      <span className="min-w-0 flex-1 text-[12.5px] [overflow-wrap:anywhere]">
                        {q.writeInPlaceholder ?? feedbackPlaceholder ?? t('approval.adjustInstructions')}
                      </span>
                    </button>
                  )
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Answered summary after decision */}
      {!isPending && answeredSummary && answeredSummary.length > 0 ? (
        <div className="flex flex-col gap-1 border-l-2 border-zv-line-subtle pl-2.5 text-[12px] text-zv-secondary">
          {answeredSummary.map((ans) => {
            const q = questions?.find((item) => item.id === ans.questionId);
            const labels = ans.selectedOptionIds.map(
              (optId) => q?.options.find((o) => o.id === optId)?.label ?? optId,
            );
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
        <div className="flex items-start gap-2 rounded-xl bg-zv-sunken/80 px-3 py-2">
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
              className="w-full resize-none bg-transparent text-[12px] leading-relaxed text-zv-primary placeholder:text-zv-secondary focus:outline-none"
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

      {/* Scope selector (e.g. once / session / always) */}
      {isPending && !isFeedbackOpen && scopeOptions && scopeOptions.length > 1 && onScopeChange ? (
        <div
          role="radiogroup"
          aria-label={scopeLabel ?? t('approval.actionTitle')}
          className="inline-flex w-fit flex-wrap items-center gap-0.5 rounded-xl bg-zv-sunken/80 p-0.5"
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
                className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'bg-zv-raised text-zv-primary shadow-zv-sm'
                    : 'text-zv-secondary hover:text-zv-primary'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Footer Actions — minimal, no clutter */}
      {isPending && !isFeedbackOpen ? (
        <div
          data-testid={testIds?.actions ?? `decision-actions-${id}`}
          className="flex flex-wrap items-center justify-between gap-2 pt-1"
        >
          <div className="flex flex-wrap items-center gap-1">
            {!hasCustomQuestions && onFeedback ? (
              <button
                type="button"
                className={GHOST_BTN_CLASS}
                disabled={busy}
                title={feedbackHint}
                onClick={() => setIsFeedbackOpen(true)}
              >
                {feedbackLabel ?? t('approval.adjustInstructions')}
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
                <button
                  type="button"
                  className={PRIMARY_BTN_CLASS}
                  disabled={!canSubmitCustomAnswers || busy}
                  aria-keyshortcuts={questions?.length === 1 ? 'Enter' : undefined}
                  onClick={handleSubmitQuestions}
                >
                  {confirmLabel ?? t('action.confirm')}
                  <span aria-hidden="true" className="text-[10px] opacity-60">
                    ⏎
                  </span>
                </button>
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
        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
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
    </section>
  );
};
