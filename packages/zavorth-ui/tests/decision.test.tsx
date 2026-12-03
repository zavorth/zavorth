// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { DecisionCard, hasCustomDecisionQuestions } from '../src/features/decision';
import { click, render } from './harness';

const binaryQuestions = [
  {
    id: 'approval',
    question: 'Run schema migration',
    isMultiSelect: false,
    options: [
      { id: 'approve', label: 'Approve' },
      { id: 'reject', label: 'Reject' },
    ],
    allowWriteIn: false,
  },
];

const customQuestions = [
  {
    id: 'q-strategy',
    question: 'Choose a rollout strategy',
    isMultiSelect: false,
    options: [
      { id: 'opt-canary', label: 'Canary 25%' },
      { id: 'opt-full', label: 'Full rollout' },
    ],
    allowWriteIn: false,
  },
];

describe('Decision feature', () => {
  it('classifies question sets as custom or binary', () => {
    expect(hasCustomDecisionQuestions(undefined)).toBe(false);
    expect(hasCustomDecisionQuestions([])).toBe(false);
    expect(hasCustomDecisionQuestions(binaryQuestions)).toBe(false);
    expect(hasCustomDecisionQuestions(customQuestions)).toBe(true);
    expect(hasCustomDecisionQuestions([...customQuestions, ...customQuestions])).toBe(true);
    expect(
      hasCustomDecisionQuestions([
        { ...customQuestions[0]!, allowWriteIn: true },
      ]),
    ).toBe(true);
    expect(
      hasCustomDecisionQuestions([
        { ...customQuestions[0]!, isMultiSelect: true },
      ]),
    ).toBe(true);
  });

  it('renders the binary footer for the canonical approve/reject question', async () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const view = await render(
      <DecisionCard
        id="dec-binary"
        title="Run schema migration"
        status="pending"
        statusLabel="Pending"
        questions={binaryQuestions}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );

    expect(
      Array.from(view.container.querySelectorAll('button')).map((button) => button.textContent),
    ).toEqual(['Approve', 'Deny']);

    await click(view.container.querySelector('button')!);
    expect(onApprove).toHaveBeenCalledExactlyOnceWith();

    view.unmount();
  });

  it('renders the answer footer for custom questions and submits the answers', async () => {
    const onSubmitAnswers = vi.fn();
    const onReject = vi.fn();
    const view = await render(
      <DecisionCard
        id="dec-custom"
        title="Choose a rollout strategy"
        status="pending"
        statusLabel="Pending"
        questions={customQuestions}
        onReject={onReject}
        onSubmitAnswers={onSubmitAnswers}
      />,
    );

    const option = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Canary 25%'),
    );
    expect(option).toBeTruthy();
    await click(option!);

    const confirm = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Confirm'),
    );
    expect(confirm).toBeTruthy();
    await click(confirm!);

    expect(onSubmitAnswers).toHaveBeenCalledExactlyOnceWith([
      { questionId: 'q-strategy', selectedOptionIds: ['opt-canary'] },
    ]);
    expect(onReject).not.toHaveBeenCalled();

    view.unmount();
  });

  it('localizes legacy binary answers and preserves custom option labels', async () => {
    const legacy = await render(
      <DecisionCard
        id="legacy-answered"
        title="Deploy"
        status="approved"
        statusLabel="Done"
        questions={binaryQuestions}
        answeredSummary={[{ questionId: 'approval', selectedOptionIds: ['approve'] }]}
        approveLabel="موافقة"
        rejectLabel="رفض"
      />,
    );

    expect(legacy.container.textContent).toContain('موافقة');
    expect(legacy.container.textContent).not.toContain('approve');

    legacy.unmount();

    const custom = await render(
      <DecisionCard
        id="custom-answered"
        title="Rollout"
        status="completed"
        statusLabel="Answered"
        questions={customQuestions}
        answeredSummary={[{ questionId: 'q-strategy', selectedOptionIds: ['opt-canary'] }]}
      />,
    );

    expect(custom.container.textContent).toContain('Canary 25%');

    custom.unmount();
  });
});
