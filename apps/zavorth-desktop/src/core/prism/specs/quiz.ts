import { parseChoiceOptions, type ChoiceOption } from './choice';
import { asTrimmedString, isRecord, unwrapArray } from './primitives';

/** One question of a quiz. `correctId` is absent when the model supplied no answer key. */
export interface QuizQuestion {
  readonly id: string;
  readonly question: string;
  readonly options: readonly ChoiceOption[];
  readonly correctId?: string;
  readonly explanation?: string;
}

function resolveCorrectId(raw: unknown, options: readonly ChoiceOption[]): string | undefined {
  const candidate = asTrimmedString(raw);
  if (!candidate) return undefined;
  const byId = options.find((option) => option.id === candidate);
  if (byId) return byId.id;
  const byTitle = options.find((option) => option.title === candidate);
  return byTitle?.id;
}

/**
 * Reads the questions of a quiz.
 *
 * A question without an answer key is still a question: the operator can
 * answer it and the answer is sent to the model. What the renderer refuses to
 * do is guess that the first option is correct.
 */
export function parseQuizQuestions(
  report: Record<string, unknown>,
  fallbackTitle: string,
): QuizQuestion[] {
  const unwrappedQuestions = unwrapArray(report.questions);
  const rawList = unwrappedQuestions.length > 0 ? unwrappedQuestions : [report];
  const questions: QuizQuestion[] = [];

  for (let index = 0; index < rawList.length; index += 1) {
    const entry = rawList[index];
    if (!isRecord(entry)) continue;

    const options = parseChoiceOptions(entry.options);
    if (options.length === 0) continue;

    const question =
      asTrimmedString(entry.question) ?? asTrimmedString(entry.title) ?? fallbackTitle;
    const correctId = resolveCorrectId(
      entry.correctId ?? entry.answer ?? entry.correct,
      options,
    );
    const explanation = asTrimmedString(entry.explanation);

    questions.push({
      id: asTrimmedString(entry.id) ?? `question-${index + 1}`,
      question,
      options,
      ...(correctId ? { correctId } : {}),
      ...(explanation ? { explanation } : {}),
    });
  }
  return questions;
}

/** Reports whether every question carries an answer key. */
export function hasAnswerKey(questions: readonly QuizQuestion[]): boolean {
  return questions.length > 0 && questions.every((question) => question.correctId !== undefined);
}
