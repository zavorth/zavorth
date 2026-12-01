import React, { useEffect, useId, useMemo, useState } from 'react';
import { IconCheck, IconEye, IconEyeOff, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { cn } from '@/lib/utils';
import {
  parseCodexFlashcards,
  parseCodexMarkdownTable,
  parseCodexQuiz,
} from './codexArtifactContent';

interface ArtifactContentProps {
  readonly content: string;
}

function RawArtifactContent({ content }: ArtifactContentProps) {
  return (
    <pre className="rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-foreground">
      {content}
    </pre>
  );
}

export function CodexFlashcardsViewer({ content }: ArtifactContentProps) {
  const t = useTranslator();
  const cards = useMemo(() => parseCodexFlashcards(content), [content]);
  const [revealedCards, setRevealedCards] = useState<Readonly<Record<number, boolean>>>({});

  useEffect(() => setRevealedCards({}), [content]);

  if (cards.length === 0) return <RawArtifactContent content={content} />;

  return (
    <div className="flex flex-col gap-4">
      {cards.map((card, index) => {
        const answerId = `codex-flashcard-answer-${card.number}`;
        const isRevealed = revealedCards[index] === true;
        return (
          <article
            key={`${card.number}-${card.front}`}
            className="rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="font-mono text-[11px] text-(--ui-text-tertiary)">
                  {String(card.number).padStart(2, '0')}
                </span>
                <p className="mt-2 text-sm font-medium leading-relaxed text-foreground">{card.front}</p>
              </div>
              <button
                type="button"
                aria-expanded={isRevealed}
                aria-controls={answerId}
                onClick={() =>
                  setRevealedCards((current) => ({ ...current, [index]: !isRevealed }))
                }
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground hover:bg-(--ui-control-hover-background)"
              >
                {isRevealed ? <IconEyeOff className="size-3.5" /> : <IconEye className="size-3.5" />}
                {isRevealed ? t('codex.studio.hideAnswer') : t('codex.studio.showAnswer')}
              </button>
            </div>
            <div id={answerId} hidden={!isRevealed} className="mt-4 border-t border-(--ui-stroke-tertiary) pt-4">
              <p className="text-sm leading-relaxed text-(--ui-text-secondary)">{card.back}</p>
              {card.citation && (
                <p className="mt-3 font-mono text-[11px] text-(--ui-text-tertiary)">{card.citation}</p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function CodexQuizViewer({ content }: ArtifactContentProps) {
  const t = useTranslator();
  const groupId = useId();
  const questions = useMemo(() => parseCodexQuiz(content), [content]);
  const [answers, setAnswers] = useState<Readonly<Record<number, string>>>({});
  const [isChecked, setIsChecked] = useState(false);
  const isInteractive =
    questions.length > 0 &&
    questions.every((question) => question.correctAnswer && question.options.length >= 2);

  useEffect(() => {
    setAnswers({});
    setIsChecked(false);
  }, [content]);

  if (!isInteractive) return <RawArtifactContent content={content} />;

  const answeredCount = questions.filter((question) => answers[question.number]).length;
  const correctCount = questions.filter(
    (question) => answers[question.number] === question.correctAnswer,
  ).length;

  return (
    <div className="flex flex-col gap-5">
      {questions.map((question) => (
        <fieldset
          key={`${question.number}-${question.prompt}`}
          className="rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-5"
        >
          <legend className="max-w-full px-1 text-sm font-medium leading-relaxed text-foreground">
            <span className="mr-2 font-mono text-[11px] text-(--ui-text-tertiary)">
              {String(question.number).padStart(2, '0')}
            </span>
            {question.prompt}
          </legend>
          <div className="mt-3 flex flex-col gap-2">
            {question.options.map((option) => {
              const isSelected = answers[question.number] === option.letter;
              const isCorrect = isChecked && option.letter === question.correctAnswer;
              const isIncorrect = isChecked && isSelected && !isCorrect;
              return (
                <label
                  key={option.letter}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm leading-relaxed transition-colors',
                    isCorrect
                      ? 'border-zv-line-success bg-zv-success-soft text-foreground'
                      : isIncorrect
                        ? 'border-destructive/50 bg-destructive/10 text-foreground'
                        : isSelected
                          ? 'border-foreground/40 bg-(--ui-control-hover-background) text-foreground'
                          : 'border-(--ui-stroke-tertiary) text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background)',
                  )}
                >
                  <input
                    type="radio"
                    name={`${groupId}-${question.number}`}
                    value={option.letter}
                    checked={isSelected}
                    onChange={() => {
                      setAnswers((current) => ({ ...current, [question.number]: option.letter }));
                      setIsChecked(false);
                    }}
                    className="mt-1 accent-current"
                  />
                  <span className="font-mono text-xs font-semibold">{option.letter}</span>
                  <span className="flex-1">{option.text}</span>
                  {isCorrect && <IconCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zv-success" />}
                  {isIncorrect && <IconX aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />}
                </label>
              );
            })}
          </div>
          {isChecked && question.explanation && (
            <p className="mt-3 border-t border-(--ui-stroke-tertiary) pt-3 text-xs leading-relaxed text-(--ui-text-secondary)">
              {question.explanation}
            </p>
          )}
        </fieldset>
      ))}
      <div className="flex items-center justify-between gap-3 border-t border-(--ui-stroke-tertiary) pt-4">
        <span role="status" className="text-sm font-medium text-foreground">
          {isChecked ? t('codex.studio.quizScore', { correct: correctCount, total: questions.length }) : ''}
        </span>
          <button
            type="button"
            disabled={!isChecked && answeredCount !== questions.length}
            onClick={() => {
              if (isChecked) {
                setAnswers({});
                setIsChecked(false);
              } else {
                setIsChecked(true);
              }
            }}
            className="rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-background hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isChecked ? t('codex.studio.tryAgain') : t('codex.studio.checkAnswers')}
          </button>
      </div>
    </div>
  );
}

export function CodexDataTableViewer({ content }: ArtifactContentProps) {
  const t = useTranslator();
  const table = useMemo(() => parseCodexMarkdownTable(content), [content]);

  if (!table) return <RawArtifactContent content={content} />;

  return (
    <div className="overflow-x-auto rounded-2xl border border-(--ui-stroke-tertiary)">
      <table aria-label={t('codex.studio.typeDataTable')} className="w-full border-collapse text-left text-xs">
        <thead className="bg-(--ui-control-background)">
          <tr>
            {table.headers.map((header, index) => (
              <th
                key={`${index}-${header}`}
                scope="col"
                className="border-b border-(--ui-stroke-secondary) px-4 py-3 font-semibold whitespace-nowrap text-foreground"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="odd:bg-(--ui-control-background)/20">
              {table.headers.map((_, columnIndex) => (
                <td
                  key={columnIndex}
                  className="border-b border-(--ui-stroke-tertiary)/60 px-4 py-3 align-top leading-relaxed text-(--ui-text-secondary)"
                >
                  {row[columnIndex] ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
