// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  DecisionCard,
  type DecisionCardQuestion,
} from '../src/features/decision';
import { changeInput, click, render } from './harness';

const binaryQuestions: readonly DecisionCardQuestion[] = [{
  id: 'approval',
  question: 'Approve this action?',
  isMultiSelect: false,
  options: [
    { id: 'approve', label: 'Approve' },
    { id: 'reject', label: 'Reject' },
  ],
  allowWriteIn: false,
}];

function buttonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.includes(text),
  );
  if (!button) throw new Error(`Missing button: ${text}`);
  return button;
}

describe('DecisionCard', () => {
  it('routes only execution-backed legacy binaries through native approval actions', async () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const onSubmitAnswers = vi.fn();
    const legacy = await render(
      <DecisionCard
        id="legacy"
        title="Deploy"
        status="pending"
        statusLabel="Pending decision"
        purpose="approval"
        questions={binaryQuestions}
        onApprove={onApprove}
        onReject={onReject}
        onSubmitAnswers={onSubmitAnswers}
      />,
    );

    const legacyActions = legacy.container.querySelector('[data-testid="decision-actions-legacy"]')!;
    expect(Array.from(legacyActions.querySelectorAll('button')).map((button) => button.textContent?.trim()))
      .toEqual(['Approve', 'Reject']);
    await click(buttonByText(legacyActions as HTMLElement, 'Reject'));
    expect(onReject).toHaveBeenCalledOnce();
    expect(onSubmitAnswers).not.toHaveBeenCalled();
    legacy.unmount();

    const structured = await render(
      <DecisionCard
        id="structured"
        title="Choose an outcome"
        status="pending"
        statusLabel="Pending decision"
        purpose="rollout"
        questions={binaryQuestions}
        onApprove={onApprove}
        onReject={onReject}
        onSubmitAnswers={onSubmitAnswers}
      />,
    );
    await click(structured.container.querySelector('button[aria-pressed="false"]')!);
    await click(buttonByText(structured.container, 'Confirm'));

    expect(onApprove).not.toHaveBeenCalled();
    expect(onSubmitAnswers).toHaveBeenCalledExactlyOnceWith([{
      questionId: 'approval',
      selectedOptionIds: ['approve'],
    }]);
    structured.unmount();
  });

  it('does not turn structured questions into binary approvals when answers are unavailable', async () => {
    const onApprove = vi.fn();
    const view = await render(
      <DecisionCard
        id="unavailable"
        title="Choose an outcome"
        status="pending"
        statusLabel="Pending decision"
        purpose="rollout"
        questions={binaryQuestions}
        degradedNotice="Structured answers are unavailable in this surface."
        onApprove={onApprove}
      />,
    );

    expect(Array.from(view.container.querySelectorAll('button[aria-pressed]')).every(
      (button) => (button as HTMLButtonElement).disabled,
    )).toBe(true);
    expect(Array.from(view.container.querySelectorAll('button')).some(
      (button) => button.textContent === 'Approve' || button.textContent?.includes('Confirm'),
    )).toBe(false);
    expect(view.container.textContent).toContain('Structured answers are unavailable in this surface.');
    expect(onApprove).not.toHaveBeenCalled();
    view.unmount();
  });

  it('uses explicit reconciliation labels and preserves their keyboard order', async () => {
    const onReconcile = vi.fn();
    const view = await render(
      <DecisionCard
        id="reconcile"
        title="Deploy"
        status="uncertain"
        statusLabel="Outcome unconfirmed"
        onReconcile={onReconcile}
      />,
    );

    const buttons = Array.from(view.container.querySelectorAll('button'));
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'Confirm executed',
      'Mark as failed',
    ]);
    await click(buttons[0]!);
    await click(buttons[1]!);
    expect(onReconcile).toHaveBeenNthCalledWith(1, 'succeeded');
    expect(onReconcile).toHaveBeenNthCalledWith(2, 'failed');
    view.unmount();
  });

  it('masks secrets in prose, accessible names, and command previews', async () => {
    const secret = 'sk-1234567890abcdef';
    const view = await render(
      <DecisionCard
        id="secret"
        title={`Run command with ${secret}`}
        description={`Uses ${secret}`}
        scopeLabel={secret}
        status="pending"
        statusLabel="Pending decision"
        codeBlock={`npm run deploy --token ${secret}`}
      />,
    );

    expect(view.container.textContent).toContain('npm run deploy --token');
    expect(view.container.textContent).not.toContain(secret);
    expect(view.container.querySelector('section')?.getAttribute('aria-label')).not.toContain(secret);
    expect(view.container.querySelector('[data-testid="secret-text-masked"]')).toBeTruthy();
    view.unmount();
  });

  it('clears a stale single-select write-in before submitting an option', async () => {
    const onSubmitAnswers = vi.fn();
    const questions: readonly DecisionCardQuestion[] = [{
      id: 'rollout',
      question: 'Choose a rollout',
      isMultiSelect: false,
      options: [
        { id: 'canary', label: 'Canary' },
        { id: 'full', label: 'Full' },
      ],
      allowWriteIn: true,
    }];
    const view = await render(
      <DecisionCard
        id="write-in"
        title="Choose a rollout"
        status="pending"
        statusLabel="Pending decision"
        purpose="rollout"
        questions={questions}
        onSubmitAnswers={onSubmitAnswers}
      />,
    );

    await click(view.container.querySelector('button[aria-keyshortcuts="3"]')!);
    await changeInput(view.container.querySelector('textarea')!, 'A different plan');
    await click(view.container.querySelector('button[aria-keyshortcuts="1"]')!);
    expect(view.container.querySelector('textarea')).toBeNull();
    await click(buttonByText(view.container, 'Confirm'));

    expect(onSubmitAnswers).toHaveBeenCalledExactlyOnceWith([{
      questionId: 'rollout',
      selectedOptionIds: ['canary'],
    }]);
    view.unmount();
  });

  it('advertises only the numeric shortcuts that the keyboard handler supports', async () => {
    const questions: readonly DecisionCardQuestion[] = [{
      id: 'many-options',
      question: 'Choose an option',
      isMultiSelect: false,
      options: Array.from({ length: 10 }, (_, index) => ({
        id: `option-${index + 1}`,
        label: `Option ${index + 1}`,
      })),
      allowWriteIn: true,
    }];
    const view = await render(
      <DecisionCard
        id="shortcuts"
        title="Choose an option"
        status="pending"
        statusLabel="Pending decision"
        purpose="rollout"
        questions={questions}
        onSubmitAnswers={vi.fn()}
      />,
    );

    const options = Array.from(view.container.querySelectorAll('button[aria-pressed]'));
    expect(options).toHaveLength(10);
    expect(options[8]?.getAttribute('aria-keyshortcuts')).toBe('9');
    expect(options[9]?.hasAttribute('aria-keyshortcuts')).toBe(false);
    const writeIn = Array.from(view.container.querySelectorAll('button')).find(
      (button) => !button.hasAttribute('aria-pressed') && button.textContent?.includes('Adjust instructions'),
    );
    expect(writeIn?.hasAttribute('aria-keyshortcuts')).toBe(false);
    view.unmount();

    const multipleQuestions: readonly DecisionCardQuestion[] = [
      binaryQuestions[0]!,
      {
        ...binaryQuestions[0]!,
        id: 'follow-up',
        question: 'Choose a follow-up',
        allowWriteIn: true,
      },
    ];
    const multiQuestionView = await render(
      <DecisionCard
        id="multi-question-shortcuts"
        title="Choose two outcomes"
        status="pending"
        statusLabel="Pending decision"
        purpose="rollout"
        questions={multipleQuestions}
        onSubmitAnswers={vi.fn()}
      />,
    );

    expect(multiQuestionView.container.querySelectorAll('button[aria-pressed]')).toHaveLength(4);
    expect(multiQuestionView.container.querySelectorAll('[aria-keyshortcuts]')).toHaveLength(0);
    multiQuestionView.unmount();
  });

  it('offers the host retry action only after a failed execution', async () => {
    const onRetry = vi.fn();
    const view = await render(
      <DecisionCard
        id="retry"
        title="Deploy"
        status="failed"
        statusLabel="Execution failed"
        onRetry={onRetry}
      />,
    );

    await click(buttonByText(view.container, 'Retry'));
    expect(onRetry).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('localizes recorded legacy binary answers without translating structured labels', async () => {
    const legacy = await render(
      <DecisionCard
        id="legacy-answered"
        title="Deploy"
        status="approved"
        statusLabel="تم"
        purpose="approval"
        questions={binaryQuestions}
        answeredSummary={[{ questionId: 'approval', selectedOptionIds: ['approve'] }]}
        approveLabel="موافقة"
        rejectLabel="رفض"
      />,
    );

    expect(legacy.container.textContent).toContain('موافقة');
    expect(legacy.container.textContent).not.toContain('Approve');
    legacy.unmount();

    const structured = await render(
      <DecisionCard
        id="structured-answered"
        title="Rollout"
        status="answered"
        statusLabel="Answered"
        purpose="rollout"
        questions={binaryQuestions}
        answeredSummary={[{ questionId: 'approval', selectedOptionIds: ['approve'] }]}
        approveLabel="موافقة"
      />,
    );

    expect(structured.container.textContent).toContain('Approve');
    expect(structured.container.textContent).not.toContain('موافقة');
    structured.unmount();
  });
});
