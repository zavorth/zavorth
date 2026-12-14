import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconCheck, IconChevronLeft, IconChevronRight, IconRotateClockwise, IconX } from '@tabler/icons-react';
import { recordDesktopWidgetOutcome, setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  hasAnswerKey,
  isRecord,
  parseQuizQuestions,
  type QuizQuestion,
} from '@/core/prism/specs';
import { PRISM_OPTION_ATTRIBUTE, handlePrismOptionKeyDown, type NativeRendererProps } from './types';

function answerSummary(
  questions: readonly QuizQuestion[],
  answers: Readonly<Record<string, string>>,
): string {
  return questions
    .map((question) => {
      const selected = question.options.find((option) => option.id === answers[question.id]);
      return selected ? `${question.question}: ${selected.title}` : undefined;
    })
    .filter((line): line is string => Boolean(line))
    .join('; ');
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const QuizRenderer: React.FC<NativeRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const subtitle =
    typeof report.subtitle === 'string'
      ? report.subtitle
      : typeof report.description === 'string'
        ? report.description
        : undefined;
  const questions = useMemo(
    () => parseQuizQuestions(report, widget.title),
    [report, widget.title],
  );
  const gradable = useMemo(() => hasAnswerKey(questions), [questions]);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [viewMode, setViewMode] = useState<'focus' | 'list'>(() => (questions.length >= 6 ? 'focus' : 'list'));
  const [activeIndex, setActiveIndex] = useState(0);

  const answeredCount = questions.filter((question) => Boolean(answers[question.id])).length;
  const score = gradable
    ? questions.filter((question) => answers[question.id] === question.correctId).length
    : 0;

  const handleSelectOption = (questionId: string, optionId: string): void => {
    if (submitted) return;
    const next = { ...answers, [questionId]: optionId };
    setAnswers(next);
    setDesktopWidgetState(widget.id, { answers: next });
  };

  const handleSubmit = (): void => {
    setSubmitted(true);
    setViewMode('list');
    // Persist the structured outcome first: it survives re-renders and
    // session switches, and the card shows it as a recorded result, instead
    // of the answer existing only inside the prompt the intent sends.
    if (gradable) {
      const summary = `${widget.title} — ${t('prism.widget.quiz.score', {
        correct: score,
        total: questions.length,
      })}`;
      recordDesktopWidgetOutcome(widget.id, {
        kind: 'quiz',
        summary,
        data: {
          answers: { ...answers },
          correct: score,
          total: questions.length,
          graded: true,
        },
      });
      onSendIntent(summary);
      return;
    }
    const summary = answerSummary(questions, answers);
    if (summary) {
      recordDesktopWidgetOutcome(widget.id, {
        kind: 'quiz',
        summary,
        data: { answers: { ...answers }, graded: false },
      });
      onSendIntent(summary);
    }
  };

  const handleReset = (): void => {
    setAnswers({});
    setSubmitted(false);
    setActiveIndex(0);
    setViewMode(questions.length >= 6 ? 'focus' : 'list');
    setDesktopWidgetState(widget.id, { answers: {} });
  };

  if (questions.length === 0) {
    return <div className="p-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>;
  }

  const visibleQuestions =
    viewMode === 'focus' && !submitted
      ? [{ question: questions[Math.min(activeIndex, questions.length - 1)]!, index: Math.min(activeIndex, questions.length - 1) }]
      : questions.map((question, index) => ({ question, index }));

  return (
    <div className="flex flex-col px-5 py-4 gap-3" data-testid="native-prism-quiz">
      {/* Clean Editorial Header */}
      <div className="flex items-start justify-between gap-3 pr-8">
        <div className="min-w-0 flex-1">
          <div className="text-[14.5px] font-semibold tracking-tight text-zv-primary">
            {widget.title}
          </div>
          {subtitle && (
            <div className="mt-0.5 text-[12px] text-zv-muted">{subtitle}</div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {questions.length >= 6 && !submitted && (
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'focus' ? 'list' : 'focus')}
              className="rounded-full bg-zv-sunken/70 px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
            >
              {viewMode === 'focus' ? `${questions.length}` : '1 / 1'}
            </button>
          )}
          <span className="rounded-full bg-zv-info/10 px-2.5 py-0.5 text-[11px] font-medium text-zv-info tabular-nums">
            {answeredCount}/{questions.length}
          </span>
        </div>
      </div>

      {!gradable && (
        <div
          data-testid="prism-quiz-no-answer-key"
          className="text-[11.5px] text-zv-muted"
        >
          {t('prism.widget.quiz.noAnswerKey')}
        </div>
      )}

      {/* Borderless Question List */}
      <div className={viewMode === 'list' ? 'flex flex-col divide-y divide-zv-line-subtle/50' : 'flex flex-col'}>
        {visibleQuestions.map(({ question, index: questionIndex }) => {
          const selectedId = answers[question.id];
          const isAnswered = Boolean(selectedId);
          const showImmediateFeedback = submitted && gradable;
          const useInlineOptions =
            question.options.length > 0 &&
            question.options.length <= 3 &&
            question.options.every((opt) => opt.title.trim().length <= 22);

          return (
            <div
              key={question.id}
              className={`flex flex-col gap-2.5 ${viewMode === 'list' ? 'py-3.5 first:pt-1 last:pb-1' : 'py-1'}`}
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[11.5px] font-medium text-zv-muted tabular-nums">
                  {questionIndex + 1} / {questions.length}
                </span>
                <div className="text-[13.5px] font-normal leading-relaxed text-zv-primary">
                  {question.question}
                </div>
              </div>

              <div
                onKeyDown={handlePrismOptionKeyDown}
                className={useInlineOptions ? 'flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5' : 'flex flex-col gap-1 pt-0.5'}
              >
                {question.options.map((option, optIdx) => {
                  const isChecked = selectedId === option.id;
                  const isCorrect = gradable && option.id === question.correctId;
                  const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                  let textClass = isChecked
                    ? 'text-zv-primary font-medium'
                    : 'text-zv-secondary hover:text-zv-primary';
                  let radioClass = isChecked
                    ? 'border-zv-primary bg-zv-primary'
                    : 'border-zv-line-strong/80 bg-transparent group-hover:border-zv-secondary';

                  if (showImmediateFeedback) {
                    if (isCorrect) {
                      textClass = 'text-zv-success font-medium';
                      radioClass = 'border-zv-success-solid bg-zv-success-solid';
                    } else if (isChecked) {
                      textClass = 'text-zv-danger font-medium';
                      radioClass = 'border-zv-danger-solid bg-zv-danger-solid';
                    } else {
                      textClass = 'text-zv-muted opacity-65';
                      radioClass = 'border-zv-line/60 bg-transparent';
                    }
                  }

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={submitted}
                      {...{ [PRISM_OPTION_ATTRIBUTE]: true }}
                      aria-pressed={isChecked}
                      onClick={() => handleSelectOption(question.id, option.id)}
                      className={`group flex items-center gap-2.5 rounded-lg py-1.5 text-left text-[13px] transition-colors ${
                        useInlineOptions ? 'px-1' : 'px-2 -mx-2 hover:bg-zv-hover/40'
                      } ${
                        submitted ? 'cursor-default hover:bg-transparent' : 'cursor-pointer'
                      } ${textClass}`}
                    >
                      <span
                        className={`flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${radioClass}`}
                      >
                        {showImmediateFeedback && isCorrect ? (
                          <IconCheck size={10} stroke={2.6} className="text-white" />
                        ) : showImmediateFeedback && isChecked ? (
                          <IconX size={10} stroke={2.6} className="text-white" />
                        ) : isChecked ? (
                          <span className="size-1.5 rounded-full bg-zv-canvas" />
                        ) : null}
                      </span>
                      <span className="leading-snug">
                        {!useInlineOptions && (
                          <span className="mr-1.5 text-[11.5px] font-medium text-zv-muted">{letter}.</span>
                        )}
                        {option.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {submitted && question.explanation && (
                <div className="mt-0.5 border-l-2 border-zv-line pl-3 text-[12px] leading-relaxed text-zv-secondary">
                  {question.explanation}
                </div>
              )}

              {viewMode === 'focus' && !submitted && questions.length > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary disabled:opacity-35 cursor-pointer disabled:cursor-default transition-colors"
                  >
                    <IconChevronLeft size={14} />
                    <span>{activeIndex > 0 ? activeIndex : 1}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {questions.map((q, idx) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={String(idx + 1)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === activeIndex
                            ? 'w-4 bg-zv-primary'
                            : answers[q.id]
                              ? 'w-1.5 bg-zv-secondary/70'
                              : 'w-1.5 bg-zv-line-strong/60 hover:bg-zv-muted'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={activeIndex >= questions.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer disabled:cursor-default disabled:opacity-35 ${
                      isAnswered && activeIndex < questions.length - 1
                        ? 'text-zv-primary hover:bg-zv-hover'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <span>{Math.min(questions.length, activeIndex + 2)}</span>
                    <IconChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Clean Editorial Answer Key + Footer */}
      {submitted ? (
        <div className="flex flex-col gap-2.5 border-t border-zv-line-subtle/50 pt-3">
          {gradable && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-zv-primary">
                {t('prism.widget.quiz.score', { correct: score, total: questions.length })}
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors"
              >
                <IconRotateClockwise size={12} />
                <span>{t('action.retry')}</span>
              </button>
            </div>
          )}

          {gradable && (
            <div
              data-testid="prism-quiz-answer-key"
              className="flex flex-col gap-1 text-[12.5px] text-zv-secondary"
            >
              {questions.map((q, idx) => {
                const chosenOpt = q.options.find((o) => o.id === answers[q.id]);
                const correctOpt = q.options.find((o) => o.id === q.correctId);
                const isRight = answers[q.id] === q.correctId;
                return (
                  <div key={q.id} className="flex items-center justify-between gap-3 py-0.5">
                    <span className="truncate">
                      <span className="text-zv-muted tabular-nums mr-1.5">{idx + 1}.</span>
                      <span className={isRight ? 'text-zv-primary' : 'text-zv-danger'}>
                        {chosenOpt?.title ?? '—'}
                      </span>
                      {!isRight && correctOpt && (
                        <span className="text-zv-muted"> · {correctOpt.title}</span>
                      )}
                    </span>
                    {isRight ? (
                      <IconCheck size={14} stroke={2.2} className="text-zv-success shrink-0" />
                    ) : (
                      <IconX size={14} stroke={2.2} className="text-zv-danger shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!gradable && (
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-zv-muted tabular-nums">
                {answeredCount}/{questions.length}
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors"
              >
                <IconRotateClockwise size={12} />
                <span>{t('action.retry')}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="pt-1">
          <button
            type="button"
            data-testid="prism-quiz-finish"
            disabled={answeredCount === 0}
            onClick={handleSubmit}
            className="w-full cursor-pointer rounded-xl bg-zv-sunken hover:bg-zv-hover border border-zv-line/60 px-4 py-2 text-[12.5px] font-medium text-zv-primary disabled:cursor-default disabled:opacity-40 transition-colors"
          >
            {t('action.done')}
          </button>
        </div>
      )}
    </div>
  );
};
