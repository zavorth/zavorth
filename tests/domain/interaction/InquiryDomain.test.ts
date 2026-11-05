/**
 * Behavior contracts for the inquiry domain types (Fase 31, F31.1).
 *
 * The contracts are pure data — Zod schemas that define what a valid
 * inquiry looks like and what a valid decision result carries. Every
 * test asserts structural invariants (what shapes are accepted/rejected),
 * never snapshot values.
 */

import { InquiryActionPayloadZod } from '../../../src/domain/surface/domain/interaction/InquiryActionPayload.js';
import { InquiryOptionZod } from '../../../src/domain/surface/domain/interaction/InquiryOption.js';
import { InquiryQuestionZod } from '../../../src/domain/surface/domain/interaction/InquiryQuestion.js';
import { InquiryPromptEntityZod, INQUIRY_PURPOSE_VALUES, type InquiryPromptEntity } from '../../../src/domain/surface/domain/interaction/InquiryPromptEntity.js';
import { InquiryDecisionResultZod, InquiryQuestionAnswerZod, INQUIRY_DECISION_STATUS_VALUES, type InquiryDecisionResult } from '../../../src/domain/surface/domain/interaction/InquiryDecisionResult.js';

function makePrompt(overrides?: Partial<InquiryPromptEntity>): InquiryPromptEntity {
  return {
    id: 'inquiry-1',
    correlationId: 'run-abc',
    purpose: 'approval',
    title: 'Cache cleanup approval',
    questions: [
      {
        id: 'q-duration',
        question: 'How long should the cleanup permission last?',
        isMultiSelect: false,
        options: [
          {
            id: 'opt-1h',
            label: 'Permit for 1 hour',
            isRecommended: true,
            actionPayload: {
              toolName: 'filesystem.cleanup',
              riskLevel: 'medium',
              suggestedDurationMinutes: 60,
            },
          },
          {
            id: 'opt-always',
            label: 'Permit always',
            actionPayload: { toolName: 'filesystem.cleanup', riskLevel: 'medium' },
          },
        ],
        allowWriteIn: true,
        writeInPlaceholder: 'Type your own duration',
      },
    ],
    timeoutMs: 120000,
    allowDefer: true,
    ...overrides,
  };
}

function makeDecision(overrides?: Partial<InquiryDecisionResult>): InquiryDecisionResult {
  return {
    promptId: 'inquiry-1',
    status: 'resolved',
    answers: [
      {
        questionId: 'q-duration',
        selectedOptionIds: ['opt-1h'],
      },
    ],
    ...overrides,
  };
}

describe('InquiryActionPayload', () => {
  it('accepts a full payload with duration', () => {
    const result = InquiryActionPayloadZod.safeParse({
      toolName: 'shell.exec',
      command: 'rm -rf /tmp/cache',
      riskLevel: 'high',
      suggestedDurationMinutes: 30,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a payload without optional fields', () => {
    const result = InquiryActionPayloadZod.safeParse({ toolName: 'filesystem.read' });
    expect(result.success).toBe(true);
  });

  it('rejects empty toolName', () => {
    const result = InquiryActionPayloadZod.safeParse({ toolName: '' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid riskLevel', () => {
    const result = InquiryActionPayloadZod.safeParse({
      toolName: 'shell.exec',
      riskLevel: 'extreme',
    });
    expect(result.success).toBe(false);
  });
});

describe('InquiryOption', () => {
  it('accepts an option with actionPayload', () => {
    const result = InquiryOptionZod.safeParse({
      id: 'opt-1',
      label: 'Permit',
      isRecommended: true,
      actionPayload: { toolName: 'filesystem.write', suggestedDurationMinutes: 120 },
    });
    expect(result.success).toBe(true);
  });

  it('accepts an option with zero extras', () => {
    const result = InquiryOptionZod.safeParse({ id: 'opt-bare', label: 'Deny' });
    expect(result.success).toBe(true);
  });

  it('rejects empty id', () => {
    const result = InquiryOptionZod.safeParse({ id: '', label: 'X' });
    expect(result.success).toBe(false);
  });
});

describe('InquiryQuestion', () => {
  it('accepts a multi-select question with write-in', () => {
    const result = InquiryQuestionZod.safeParse({
      id: 'q-folders',
      question: 'Which folders?',
      isMultiSelect: true,
      options: [
        { id: 'f-src', label: '/src' },
        { id: 'f-docs', label: '/docs' },
      ],
      allowWriteIn: true,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a question with zero options (write-in only)', () => {
    const result = InquiryQuestionZod.safeParse({
      id: 'q-custom',
      question: 'Describe the configuration you want',
      isMultiSelect: false,
      options: [],
      allowWriteIn: true,
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty question text', () => {
    const result = InquiryQuestionZod.safeParse({
      id: 'q-x',
      question: '',
      isMultiSelect: false,
      options: [],
      allowWriteIn: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('InquiryPromptEntity', () => {
  it('accepts a valid approval prompt', () => {
    const result = InquiryPromptEntityZod.safeParse(makePrompt());
    expect(result.success).toBe(true);
  });

  it('accepts 1 to N questions (rule 21: LLM decides)', () => {
    const threeQuestions = makePrompt({
      questions: [
        { id: 'q1', question: 'Which scope?', isMultiSelect: false, options: [{ id: 'o1', label: 'Read' }], allowWriteIn: false },
        { id: 'q2', question: 'Which duration?', isMultiSelect: false, options: [{ id: 'o2', label: '1h' }], allowWriteIn: true },
        { id: 'q3', question: 'Notify?', isMultiSelect: false, options: [{ id: 'o3', label: 'Yes' }], allowWriteIn: true },
      ],
    });
    expect(InquiryPromptEntityZod.safeParse(threeQuestions).success).toBe(true);
  });

  it('accepts a clarification prompt with zero options and write-in only', () => {
    const result = InquiryPromptEntityZod.safeParse(
      makePrompt({
        purpose: 'clarification',
        questions: [
          { id: 'q-clarify', question: 'What did you mean by "clean it up"?', isMultiSelect: false, options: [], allowWriteIn: true },
        ],
      }),
    );
    expect(result.success).toBe(true);
  });

  it('rejects zero questions', () => {
    const result = InquiryPromptEntityZod.safeParse(makePrompt({ questions: [] }));
    expect(result.success).toBe(false);
  });

  it('rejects unknown purpose', () => {
    const result = InquiryPromptEntityZod.safeParse(makePrompt({ purpose: 'random' as never }));
    expect(result.success).toBe(false);
  });

  it('rejects timeout below 1 second', () => {
    const result = InquiryPromptEntityZod.safeParse(makePrompt({ timeoutMs: 500 }));
    expect(result.success).toBe(false);
  });

  it('includes all declared purposes', () => {
    expect(INQUIRY_PURPOSE_VALUES).toContain('approval');
    expect(INQUIRY_PURPOSE_VALUES).toContain('batch_permissions');
    expect(INQUIRY_PURPOSE_VALUES).toContain('clarification');
    expect(INQUIRY_PURPOSE_VALUES).toContain('solution_picker');
    expect(INQUIRY_PURPOSE_VALUES).toContain('custom_config');
  });
});

describe('InquiryQuestionAnswer', () => {
  it('accepts an answer with selections and write-in', () => {
    const result = InquiryQuestionAnswerZod.safeParse({
      questionId: 'q-folders',
      selectedOptionIds: ['f-src', 'f-docs'],
      writeInText: 'also /tests',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an answer with zero selections (write-in only)', () => {
    const result = InquiryQuestionAnswerZod.safeParse({
      questionId: 'q-custom',
      selectedOptionIds: [],
      writeInText: 'just this once',
    });
    expect(result.success).toBe(true);
  });
});

describe('InquiryDecisionResult', () => {
  it('accepts a resolved decision', () => {
    const result = InquiryDecisionResultZod.safeParse(makeDecision());
    expect(result.success).toBe(true);
  });

  it('accepts a deferred decision with zero answers', () => {
    const result = InquiryDecisionResultZod.safeParse(
      makeDecision({ status: 'deferred', answers: [] }),
    );
    expect(result.success).toBe(true);
  });

  it('accepts a cancelled decision', () => {
    const result = InquiryDecisionResultZod.safeParse(
      makeDecision({ status: 'cancelled', answers: [] }),
    );
    expect(result.success).toBe(true);
  });

  it('accepts a timeout decision', () => {
    const result = InquiryDecisionResultZod.safeParse(
      makeDecision({ status: 'timeout', answers: [] }),
    );
    expect(result.success).toBe(true);
  });

  it('rejects unknown status', () => {
    const result = InquiryDecisionResultZod.safeParse(
      makeDecision({ status: 'maybe' as never }),
    );
    expect(result.success).toBe(false);
  });

  it('includes all declared statuses', () => {
    expect(INQUIRY_DECISION_STATUS_VALUES).toContain('resolved');
    expect(INQUIRY_DECISION_STATUS_VALUES).toContain('deferred');
    expect(INQUIRY_DECISION_STATUS_VALUES).toContain('cancelled');
    expect(INQUIRY_DECISION_STATUS_VALUES).toContain('timeout');
  });
});
