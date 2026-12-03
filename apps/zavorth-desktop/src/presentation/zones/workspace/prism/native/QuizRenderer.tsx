import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconCheck, IconRotateClockwise, IconX } from '@tabler/icons-react';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  hasAnswerKey,
  isRecord,
  parseQuizQuestions,
  type QuizQuestion,
} from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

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
    if (gradable) {
      onSendIntent(
        `${widget.title} — ${t('prism.widget.quiz.score', {
          correct: score,
          total: questions.length,
        })}`,
      );
      return;
    }
    const summary = answerSummary(questions, answers);
    if (summary) onSendIntent(summary);
  };

  const handleReset = (): void => {
    setAnswers({});
    setSubmitted(false);
    setDesktopWidgetState(widget.id, { answers: {} });
  };

  if (questions.length === 0) {
    return <div className="p-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>;
  }

  return (
    <div className="flex flex-col px-5 py-4" data-testid="native-prism-quiz">
      <div className="flex items-start justify-between gap-3 pb-3 pr-8">
        <div className="min-w-0 flex-1">
          <div className="text-[14.5px] font-semibold tracking-tight text-zv-primary">
            {widget.title}
          </div>
          {subtitle && <div className="mt-1 text-[12.5px] text-zv-muted">{subtitle}</div>}
        </div>
        <span className="shrink-0 rounded-md bg-zv-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-zv-accent">
          {answeredCount}/{questions.length}
        </span>
      </div>

      {!gradable && (
        <div
          data-testid="prism-quiz-no-answer-key"
          className="mb-2 rounded-lg border border-zv-line-subtle bg-zv-sunken/40 px-3 py-2 text-[11.5px] text-zv-muted"
        >
          {t('prism.widget.quiz.noAnswerKey')}
        </div>
      )}

      <div className="divide-y divide-zv-line-subtle/60">
        {questions.map((question, questionIndex) => {
          const selectedId = answers[question.id];
          const isInlineOptions =
            question.options.length <= 2 && question.options.every((option) => option.title.length <= 16);

          return (
            <div key={question.id} className="flex flex-col gap-2.5 py-3.5 first:pt-2">
              <div className="text-[13.5px] font-medium leading-relaxed text-zv-primary">
                {questionIndex + 1}. {question.question}
              </div>

              <div
                className={
                  isInlineOptions ? 'flex flex-wrap items-center gap-6' : 'flex flex-col gap-2'
                }
              >
                {question.options.map((option) => {
                  const isChecked = selectedId === option.id;
                  const isCorrect = gradable && option.id === question.correctId;

                  let circleClass = isChecked
                    ? 'border-zv-primary bg-zv-primary'
                    : 'border-zv-line-strong bg-transparent';
                  let labelClass = isChecked ? 'font-medium text-zv-primary' : 'text-zv-secondary';

                  if (submitted && gradable) {
                    if (isCorrect) {
                      circleClass = 'border-zv-success-solid bg-zv-success-solid';
                      labelClass = 'font-medium text-zv-success';
                    } else if (isChecked) {
                      circleClass = 'border-zv-danger-solid bg-zv-danger-solid';
                      labelClass = 'text-zv-danger';
                    }
                  }

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={submitted}
                      aria-pressed={isChecked}
                      onClick={() => handleSelectOption(question.id, option.id)}
                      className={`inline-flex items-center gap-2.5 text-left text-[13px] transition-colors ${
                        submitted ? 'cursor-default' : 'cursor-pointer hover:text-zv-primary'
                      }`}
                    >
                      <span
                        className={`flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${circleClass}`}
                      >
                        {submitted && gradable && isCorrect ? (
                          <IconCheck size={10} className="text-white" />
                        ) : submitted && gradable && isChecked ? (
                          <IconX size={10} className="text-white" />
                        ) : isChecked ? (
                          <span className="size-1.5 rounded-full bg-zv-canvas" />
                        ) : null}
                      </span>
                      <span className={labelClass}>{option.title}</span>
                    </button>
                  );
                })}
              </div>

              {submitted && question.explanation && (
                <div className="pt-0.5 text-[12px] leading-relaxed text-zv-muted">
                  {question.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2 border-t border-zv-line-subtle/60 pt-3">
        {submitted ? (
          <>
            {gradable ? (
              <span className="font-mono text-[12px] text-zv-primary">
                {t('prism.widget.quiz.score', { correct: score, total: questions.length })}{' '}
                <span className="text-zv-muted">
                  ({Math.round((score / questions.length) * 100)}%)
                </span>
              </span>
            ) : (
              <span className="font-mono text-[12px] text-zv-muted">
                {answeredCount}/{questions.length}
              </span>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zv-line px-3 py-1 text-[12px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
            >
              <IconRotateClockwise size={12} />
              <span>{t('action.retry')}</span>
            </button>
          </>
        ) : (
          <>
            <span className="text-[11.5px] text-zv-muted">
              {answeredCount}/{questions.length}
            </span>
            <button
              type="button"
              data-testid="prism-quiz-finish"
              disabled={answeredCount === 0}
              onClick={handleSubmit}
              className="cursor-pointer rounded-lg bg-zv-primary px-3.5 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            >
              {t('action.done')}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
