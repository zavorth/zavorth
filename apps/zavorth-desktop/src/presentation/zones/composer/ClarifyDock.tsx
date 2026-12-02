import React, { useMemo } from 'react';
import {
  DecisionCard,
  type DecisionCardAnswerInput,
  type DecisionCardQuestion,
  useTranslator,
} from '@zavorth/ui';

export interface ClarifyDockProps {
  readonly id: string;
  readonly question: string;
  readonly options: readonly string[];
  readonly multiSelect?: boolean;
  readonly questions?: readonly DecisionCardQuestion[];
  readonly queuePosition?: number;
  readonly queueCount?: number;
  readonly onSubmit: (
    answer: string | readonly string[] | readonly DecisionCardAnswerInput[],
  ) => void;
  readonly onSkip?: () => void;
}

export const ClarifyDock: React.FC<ClarifyDockProps> = ({
  id,
  question,
  options,
  multiSelect = false,
  questions,
  queuePosition,
  queueCount,
  onSubmit,
  onSkip,
}) => {
  const t = useTranslator();

  const normalizedQuestions = useMemo<readonly DecisionCardQuestion[]>(() => {
    if (questions && questions.length > 0) {
      return questions;
    }
    return [
      {
        id: 'clarify-q1',
        question,
        isMultiSelect: multiSelect,
        options: options.map((opt) => ({ id: opt, label: opt })),
        allowWriteIn: true,
        writeInPlaceholder: t('composer.clarify.customPlaceholder'),
      },
    ];
  }, [multiSelect, options, question, questions, t]);

  const handleAnswers = (answers: readonly DecisionCardAnswerInput[]) => {
    if (questions && questions.length > 0) {
      onSubmit(answers);
      return;
    }
    const first = answers[0];
    if (!first) return;
    const writeIn = first.writeInText?.trim();
    if (writeIn) {
      onSubmit(writeIn);
      return;
    }
    if (multiSelect) {
      onSubmit(first.selectedOptionIds);
    } else if (first.selectedOptionIds[0]) {
      onSubmit(first.selectedOptionIds[0]);
    }
  };

  return (
    <div data-testid="clarify-dock" data-request-id={id}>
      <DecisionCard
        id={id}
        title={question || normalizedQuestions[0]?.question || t('approval.actionTitle')}
        status="pending"
        statusLabel={t('conversations.pending')}
        questions={normalizedQuestions}
        confirmLabel={t('action.confirm')}
        rejectLabel={t('composer.clarify.skip')}
        feedbackPlaceholder={t('composer.clarify.customPlaceholder')}
        collapsible
        queuePosition={queuePosition}
        queueCount={queueCount}
        onSubmitAnswers={handleAnswers}
        onReject={onSkip}
      />
    </div>
  );
};
