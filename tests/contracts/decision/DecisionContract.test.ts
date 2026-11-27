import { describe, expect, it } from '@jest/globals';
import type { ConversationId, OrgId, UserId } from '../../../packages/gateway-client-core/src/protocol.js';
import {
  DECISION_CONTRACT_VERSION,
  DECISION_SCOPES,
  DECISION_STATES,
  DecisionAnswerZod,
  DecisionEventZod,
  DecisionReceiptZod,
  DecisionRequestZod,
  type DecisionRequest,
} from '../../../src/contracts/decision/DecisionContract.js';
import {
  DECISION_CARD_VERSION,
  DecisionCardZod,
} from '../../../src/contracts/decision/DecisionCardContract.js';

function makeBaseRequest(overrides: Partial<DecisionRequest> = {}): DecisionRequest {
  return {
    version: DECISION_CONTRACT_VERSION,
    id: 'dec-1',
    orgId: 'org-acme' as OrgId,
    conversationId: 'conv-1' as ConversationId,
    correlationId: 'corr-1',
    purpose: 'approval',
    optionSource: 'constrained',
    title: 'Approve production deploy',
    description: 'Deploy build #42 to production cluster.',
    questions: [
      {
        id: 'q-1',
        question: 'Allow this deployment?',
        isMultiSelect: false,
        options: [
          {
            id: 'approve',
            label: 'Approve',
            style: 'success',
            scope: 'once',
            actionPayload: { toolName: 'deploy.prod', buildId: 42 },
          },
          {
            id: 'reject',
            label: 'Reject',
            style: 'danger',
          },
        ],
        allowWriteIn: false,
      },
    ],
    defaultOptionId: 'reject',
    allowDefer: false,
    requestedBy: 'agent-ops',
    approvers: { role: 'owner', people: ['alice' as UserId] },
    scope: 'once',
    riskLevel: 'high',
    ownerOnly: true,
    expiresAt: 2_000_000,
    revision: 1,
    priority: 10,
    execution: {
      required: true,
      idempotencyKey: 'decision:org-acme:dec-1',
      executorRef: 'tool:deploy.prod',
    },
    state: 'pending',
    answers: [],
    receipts: [],
    createdAt: 1_000_000,
    updatedAt: 1_000_000,
    ...overrides,
  };
}

describe('Phase 0 — Unified DecisionContract & Parity', () => {
  it('validates approval (constrained), clarification (open write-in), choice (authored), and multi-question config', () => {
    const approval = makeBaseRequest();
    expect(DecisionRequestZod.parse(approval).id).toBe('dec-1');

    const clarification = makeBaseRequest({
      id: 'dec-clarify',
      purpose: 'clarification',
      optionSource: 'authored',
      riskLevel: 'low',
      ownerOnly: false,
      execution: undefined,
      questions: [
        {
          id: 'q-clarify',
          question: 'Which environment should be targeted?',
          isMultiSelect: false,
          options: [],
          allowWriteIn: true,
          writeInPlaceholder: 'Enter environment name',
        },
      ],
    });
    expect(DecisionRequestZod.parse(clarification).questions[0]?.options).toHaveLength(0);

    const picker = makeBaseRequest({
      id: 'dec-picker',
      purpose: 'solution_picker',
      optionSource: 'authored',
      riskLevel: 'low',
      execution: undefined,
      questions: [
        {
          id: 'q-pick',
          question: 'Choose database engine',
          isMultiSelect: true,
          options: [
            { id: 'pg', label: 'PostgreSQL', isRecommended: true },
            { id: 'sqlite', label: 'SQLite' },
            { id: 'mysql', label: 'MySQL' },
          ],
          allowWriteIn: true,
        },
      ],
    });
    expect(DecisionRequestZod.parse(picker).questions[0]?.isMultiSelect).toBe(true);
  });

  it('rejects authored optionSource for high-risk, execution-required, spend, and transaction decisions', () => {
    expect(() =>
      DecisionRequestZod.parse(
        makeBaseRequest({
          optionSource: 'authored',
          riskLevel: 'high',
        }),
      ),
    ).toThrow(/constrained/);

    expect(() =>
      DecisionRequestZod.parse(
        makeBaseRequest({
          optionSource: 'authored',
          riskLevel: 'low',
          execution: {
            required: true,
            idempotencyKey: 'decision:org-acme:dec-1',
            executorRef: 'permission:fs',
          },
        }),
      ),
    ).toThrow(/constrained/);

    expect(() =>
      DecisionRequestZod.parse(
        makeBaseRequest({
          purpose: 'transaction',
          optionSource: 'authored',
          riskLevel: 'low',
          execution: undefined,
        }),
      ),
    ).toThrow(/constrained/);

    expect(() =>
      DecisionRequestZod.parse(
        makeBaseRequest({
          purpose: 'spend',
          optionSource: 'authored',
          riskLevel: 'low',
          execution: undefined,
        }),
      ),
    ).toThrow(/constrained/);

    expect(() =>
      DecisionRequestZod.parse(
        makeBaseRequest({
          purpose: 'solution_picker',
          optionSource: 'authored',
          riskLevel: 'low',
          execution: undefined,
          questions: [
            {
              id: 'q-authored-payload',
              question: 'Pick action',
              isMultiSelect: false,
              options: [
                {
                  id: 'inject',
                  label: 'Run command',
                  actionPayload: { toolName: 'shell.exec', command: 'rm -rf /' },
                },
              ],
              allowWriteIn: false,
            },
          ],
        }),
      ),
    ).toThrow(/actionPayload/);

    // constrained + actionPayload remains valid.
    expect(DecisionRequestZod.parse(makeBaseRequest()).questions[0]?.options[0]?.actionPayload).toEqual({
      toolName: 'deploy.prod',
      buildId: 42,
    });
  });

  it('covers all legacy scopes, states, typed answers, receipts, events, and DecisionCard contract', () => {
    expect(DECISION_SCOPES).toEqual(['once', 'session', 'duration', 'always', 'host']);
    expect(DECISION_STATES).toContain('uncertain');
    expect(DECISION_STATES).not.toContain('approved');

    const answer = DecisionAnswerZod.parse({
      questionId: 'q-1',
      selectedOptionIds: ['approve'],
      writeInText: 'Approved for release window',
      answeredBy: 'alice',
      answeredAt: 1_000_500,
      revision: 1,
    });
    expect(answer.selectedOptionIds).toEqual(['approve']);

    const receipt = DecisionReceiptZod.parse({
      id: 'rcpt-1',
      decisionId: 'dec-1',
      kind: 'execution',
      outcome: 'uncertain',
      summary: 'Gateway timed out after dispatch',
      actor: 'system',
      at: 1_000_900,
    });
    expect(receipt.outcome).toBe('uncertain');

    const event = DecisionEventZod.parse({
      id: 'evt-1',
      seq: 1,
      orgId: 'org-acme',
      conversationId: 'conv-1',
      type: 'decision.uncertain',
      decisionId: 'dec-1',
      revision: 1,
      payload: { reason: 'timeout' },
      createdAt: 1_000_900,
    });
    expect(event.type).toBe('decision.uncertain');

    const card = DecisionCardZod.parse({
      version: DECISION_CARD_VERSION,
      contractVersion: DECISION_CONTRACT_VERSION,
      id: 'dec-1',
      revision: 1,
      state: 'pending',
      purpose: 'approval',
      title: 'Approve production deploy',
      blocks: [],
      questions: makeBaseRequest().questions,
      expiresAt: 2_000_000,
      ownerOnly: true,
      priority: 10,
      requires: ['text', 'inline_buttons'],
      textFallback: '[Pending decision] Approve production deploy',
      stateLabel: 'Pending decision',
    });
    expect(card.version).toBe('decision-card/v1');
  });
});
