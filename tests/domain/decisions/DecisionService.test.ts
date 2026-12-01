import { describe, expect, it } from '@jest/globals';
import type { ConversationId, OrgId, UserId } from '../../../packages/gateway-client-core/src/protocol.js';
import {
  DecisionError,
  DecisionPreExecutionError,
} from '../../../src/domain/decisions/domain/DecisionErrors.js';
import {
  assertDecisionTransition,
  canTransitionDecisionState,
} from '../../../src/domain/decisions/domain/DecisionState.js';
import { DecisionExecutor } from '../../../src/domain/decisions/application/DecisionExecutor.js';
import { DecisionPolicyEngine } from '../../../src/domain/decisions/application/DecisionPolicyEngine.js';
import {
  DecisionService,
  type DecisionActorContext,
} from '../../../src/domain/decisions/application/DecisionService.js';
import { DecisionEventBus } from '../../../src/domain/decisions/infrastructure/DecisionEventBus.js';
import { InMemoryDecisionStore } from '../../../src/domain/decisions/infrastructure/InMemoryDecisionStore.js';
import { SqliteDecisionStore } from '../../../src/domain/decisions/infrastructure/SqliteDecisionStore.js';
import type { DecisionStorePort } from '../../../src/domain/decisions/infrastructure/DecisionStore.js';

function actor(
  userId: string,
  orgId: string,
  orgRole: 'owner' | 'admin' | 'member' = 'member',
): DecisionActorContext {
  return {
    orgId: orgId as OrgId,
    userId: userId as UserId,
    orgRole,
  };
}

function createHarness(store: DecisionStorePort, nowRef: { value: number } = { value: 1_000 }) {
  const eventBus = new DecisionEventBus(store, () => nowRef.value);
  const policyEngine = new DecisionPolicyEngine();
  const executor = new DecisionExecutor(store, eventBus, () => nowRef.value);
  const service = new DecisionService({
    store,
    eventBus,
    policyEngine,
    executor,
    now: () => nowRef.value,
    maxRequestsPerHourPerRequester: 5,
  });
  return { service, eventBus, executor };
}

describe('Phase 1 — Unified DecisionService, StateMachine, PolicyEngine, Executor & Stores', () => {
  it('enforces the single state machine and blocks invalid transitions', () => {
    expect(canTransitionDecisionState('draft', 'pending')).toBe(true);
    expect(canTransitionDecisionState('pending', 'answered')).toBe(true);
    expect(canTransitionDecisionState('answered', 'executing')).toBe(true);
    expect(canTransitionDecisionState('executing', 'uncertain')).toBe(true);
    expect(canTransitionDecisionState('uncertain', 'completed', false)).toBe(false);
    expect(canTransitionDecisionState('uncertain', 'completed', true)).toBe(true);
    expect(canTransitionDecisionState('completed', 'pending')).toBe(false);

    expect(() => assertDecisionTransition('uncertain', 'executing')).toThrow(DecisionError);
  });

  it.each([
    ['InMemoryDecisionStore', () => new InMemoryDecisionStore()],
    ['SqliteDecisionStore', () => new SqliteDecisionStore(':memory:')],
  ])(
    '%s: enforces server-side revision/actor/expiry/org checks, generic timeout -> uncertain (1 side effect), and reconcile',
    async (_label, makeStore) => {
      const store = makeStore();
      const clock = { value: 10_000 };
      const { service, eventBus } = createHarness(store, clock);

      const ownerA = actor('alice', 'org-a', 'owner');
      const memberA = actor('bob', 'org-a', 'member');
      const ownerB = actor('mallory', 'org-b', 'owner');

      let sideEffects = 0;
      const req = service.createAndPublish(ownerA, {
        id: 'dec-exec-1',
        conversationId: 'conv-1' as ConversationId,
        purpose: 'approval',
        optionSource: 'constrained',
        title: 'Deploy service',
        questions: [
          {
            id: 'q-1',
            question: 'Deploy build 99?',
            isMultiSelect: false,
            options: [
              { id: 'approve', label: 'Approve', style: 'success' },
              { id: 'reject', label: 'Reject', style: 'danger' },
            ],
            allowWriteIn: false,
          },
        ],
        requestedBy: 'agent-ops',
        riskLevel: 'high',
        ownerOnly: true,
        expiresAt: 20_000,
        execution: {
          required: true,
          idempotencyKey: 'decision:org-a:dec-exec-1',
          executorRef: 'tool:deploy',
        },
      });
      expect(req.state).toBe('pending');
      expect(req.optionSource).toBe('constrained');

      // Cross-org access denied.
      expect(() => service.getRequest(ownerB, req.id)).toThrow(DecisionError);

      // Cross-org ID collision rejected; org A retains its decision.
      expect(() =>
        service.createAndPublish(ownerB, {
          id: req.id,
          purpose: 'clarification',
          optionSource: 'authored',
          title: 'Hijack attempt',
          questions: [
            {
              id: 'q-1',
              question: 'Name?',
              isMultiSelect: false,
              options: [],
              allowWriteIn: true,
            },
          ],
          requestedBy: 'mallory',
        }),
      ).toThrow(/already exists/i);
      expect(service.getRequest(ownerA, req.id).title).toBe('Deploy service');

      // Direct store saveRequest with mismatched orgId must fail with conflict.
      expect(() =>
        store.saveRequest({
          ...req,
          orgId: 'org-b' as OrgId,
        }),
      ).toThrow(/another organization/i);
      expect(service.getRequest(ownerA, req.id).orgId).toBe('org-a');

      // Non-owner rejected on ownerOnly card.
      await expect(
        service.answer(memberA, {
          decisionId: req.id,
          revision: 1,
          answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
        }),
      ).rejects.toThrow(/owner/i);

      // Stale revision rejected.
      await expect(
        service.answer(ownerA, {
          decisionId: req.id,
          revision: 99,
          answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
        }),
      ).rejects.toThrow(/revision/i);

      // Non-existent optionId rejected.
      await expect(
        service.answer(ownerA, {
          decisionId: req.id,
          revision: 1,
          answers: [{ questionId: 'q-1', selectedOptionIds: ['invented-option'] }],
        }),
      ).rejects.toThrow(/does not exist/i);

      // Generic timeout after side effect transitions to 'uncertain' and blocks blind retry.
      await expect(
        service.answer(ownerA, {
          decisionId: req.id,
          revision: 1,
          answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
          executeHandler: async () => {
            sideEffects += 1;
            throw new Error('ETIMEDOUT after side effect');
          },
        }),
      ).rejects.toThrow('ETIMEDOUT after side effect');

      expect(sideEffects).toBe(1);
      expect(service.getRequest(ownerA, req.id).state).toBe('uncertain');

      // Second answer attempt blocked while uncertain.
      await expect(
        service.answer(ownerA, {
          decisionId: req.id,
          revision: 1,
          answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
        }),
      ).rejects.toThrow(/uncertain/i);
      expect(sideEffects).toBe(1);

      // Explicit reconcile transitions uncertain -> completed and is idempotent.
      const reconciled = service.reconcile(ownerA, {
        decisionId: req.id,
        outcome: 'completed',
        evidence: 'Verified deployment build 99 is live.',
      });
      expect(reconciled.state).toBe('completed');
      const reconciledAgain = service.reconcile(ownerA, {
        decisionId: req.id,
        outcome: 'completed',
        evidence: 'Verified deployment build 99 is live.',
      });
      expect(reconciledAgain.state).toBe('completed');

      const events = eventBus.list('org-a' as OrgId);
      expect(events.map((e) => e.type)).toEqual([
        'decision.requested',
        'decision.answered',
        'decision.executing',
        'decision.uncertain',
        'decision.completed',
      ]);

      store.close();
    },
  );

  it('transitions expired requests on late answer, supports PreExecutionError -> failed, and enforces rate limit', async () => {
    const store = new InMemoryDecisionStore();
    const clock = { value: 1_000 };
    const { service } = createHarness(store, clock);
    const alice = actor('alice', 'org-a', 'owner');

    const expiring = service.createAndPublish(alice, {
      id: 'dec-exp',
      purpose: 'clarification',
      optionSource: 'authored',
      title: 'Pick mode',
      questions: [
        {
          id: 'q-1',
          question: 'Which mode?',
          isMultiSelect: false,
          options: [{ id: 'fast', label: 'Fast' }],
          allowWriteIn: true,
        },
      ],
      requestedBy: 'agent-1',
      expiresAt: 2_000,
    });

    clock.value = 3_000;
    await expect(
      service.answer(alice, {
        decisionId: expiring.id,
        revision: 1,
        answers: [{ questionId: 'q-1', selectedOptionIds: ['fast'] }],
      }),
    ).rejects.toThrow(/expired/i);
    expect(service.getRequest(alice, expiring.id).state).toBe('expired');

    const preFail = service.createAndPublish(alice, {
      id: 'dec-prefail',
      purpose: 'approval',
      optionSource: 'constrained',
      title: 'Pre-fail action',
      questions: [
        {
          id: 'q-1',
          question: 'Run?',
          isMultiSelect: false,
          options: [{ id: 'approve', label: 'Approve' }],
          allowWriteIn: false,
        },
      ],
      requestedBy: 'agent-1',
      riskLevel: 'high',
      execution: {
        required: true,
        idempotencyKey: 'decision:org-a:dec-prefail',
        executorRef: 'tool:prefail',
      },
    });
    await expect(
      service.answer(alice, {
        decisionId: preFail.id,
        revision: 1,
        answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
        executeHandler: async () => {
          throw new DecisionPreExecutionError('Validation failed before execution');
        },
      }),
    ).rejects.toThrow(DecisionPreExecutionError);
    expect(service.getRequest(alice, preFail.id).state).toBe('failed');

    // Rate limit (max 5/hour configured in harness; 2 already created for agent-1).
    for (let i = 0; i < 3; i += 1) {
      service.createAndPublish(alice, {
        purpose: 'clarification',
        optionSource: 'authored',
        title: `Q ${i}`,
        questions: [
          {
            id: 'q-1',
            question: 'Text?',
            isMultiSelect: false,
            options: [],
            allowWriteIn: true,
          },
        ],
        requestedBy: 'agent-1',
      });
    }
    expect(() =>
      service.createAndPublish(alice, {
        purpose: 'clarification',
        optionSource: 'authored',
        title: 'Over limit',
        questions: [
          {
            id: 'q-1',
            question: 'Text?',
            isMultiSelect: false,
            options: [],
            allowWriteIn: true,
          },
        ],
        requestedBy: 'agent-1',
      }),
    ).toThrow(/rate limit/i);
  });

  it('enforces constrained policy options across multi-question cards, ownerOnly/cancel auth, auto_allow, and atomic answer validation', async () => {
    const store = new InMemoryDecisionStore();
    const eventBus = new DecisionEventBus(store, () => 5_000);
    const policyEngine = new DecisionPolicyEngine([
      {
        id: 'allow-read-only',
        matches: ({ candidate }) => candidate.title.startsWith('[AUTO]'),
        outcome: 'auto_allow',
        reason: 'Low-risk read-only check',
      },
    ]);
    const service = new DecisionService({
      store,
      eventBus,
      policyEngine,
      now: () => 5_000,
    });

    const owner = actor('alice', 'org-a', 'owner');
    const namedMember = actor('bob', 'org-a', 'member');

    // 1) Caller-supplied actionPayload on constrained card is rejected.
    expect(() =>
      service.createAndPublish(owner, {
        purpose: 'approval',
        optionSource: 'constrained',
        title: 'Injected payload',
        questions: [
          {
            id: 'q-1',
            question: 'Proceed?',
            isMultiSelect: false,
            options: [{ id: 'custom', label: 'Yes', actionPayload: { cmd: 'evil' } }],
            allowWriteIn: false,
          },
        ],
        requestedBy: 'agent-ops',
        riskLevel: 'high',
      }),
    ).toThrow(/actionPayload/i);

    // 2) 2-question constrained card uses policy-generated options in BOTH questions.
    const twoQConstrained = service.createAndPublish(owner, {
      id: 'dec-2q-const',
      purpose: 'batch_permissions',
      optionSource: 'constrained',
      title: 'Two constrained questions',
      questions: [
        {
          id: 'q-1',
          question: 'Step 1?',
          isMultiSelect: false,
          options: [{ id: 'caller-fake-1', label: 'Fake 1' }],
          allowWriteIn: false,
        },
        {
          id: 'q-2',
          question: 'Step 2?',
          isMultiSelect: false,
          options: [{ id: 'caller-fake-2', label: 'Fake 2' }],
          allowWriteIn: false,
        },
      ],
      requestedBy: 'agent-ops',
      approvers: { people: [namedMember.userId] },
      ownerOnly: true,
      riskLevel: 'high',
    });
    expect(twoQConstrained.questions[0]?.options.map((o) => o.id)).toEqual(['approve', 'reject']);
    expect(twoQConstrained.questions[1]?.options.map((o) => o.id)).toEqual(['approve', 'reject']);

    // 3) Named member in approvers CANNOT answer ownerOnly card.
    await expect(
      service.answer(namedMember, {
        decisionId: twoQConstrained.id,
        revision: 1,
        answers: [
          { questionId: 'q-1', selectedOptionIds: ['approve'] },
          { questionId: 'q-2', selectedOptionIds: ['approve'] },
        ],
      }),
    ).rejects.toThrow(/owner/i);

    // 4) Regular member CANNOT cancel ownerOnly card.
    expect(() => service.cancel(namedMember, twoQConstrained.id, 'Nope')).toThrow(/owner/i);

    // 5) Missing required question fails; invalid 2nd question does NOT persist 1st question.
    await expect(
      service.answer(owner, {
        decisionId: twoQConstrained.id,
        revision: 1,
        answers: [{ questionId: 'q-1', selectedOptionIds: ['approve'] }],
      }),
    ).rejects.toThrow(/missing answer/i);
    expect(store.getAnswers(twoQConstrained.id)).toHaveLength(0);

    await expect(
      service.answer(owner, {
        decisionId: twoQConstrained.id,
        revision: 1,
        answers: [
          { questionId: 'q-1', selectedOptionIds: ['approve'] },
          { questionId: 'q-2', selectedOptionIds: ['nonexistent-option'] },
        ],
      }),
    ).rejects.toThrow(/does not exist/i);
    expect(store.getAnswers(twoQConstrained.id)).toHaveLength(0);

    // 6) auto_allow rule respects state machine transitions and executes real effects when execution.required is true.
    let autoEffects = 0;
    service.executor.register('tool:safe.read', async () => {
      autoEffects += 1;
    });

    const autoAllowed = service.createAndPublish(owner, {
      id: 'dec-auto-1',
      purpose: 'clarification',
      optionSource: 'authored',
      title: '[AUTO] Safe read',
      questions: [
        {
          id: 'q-1',
          question: 'Read?',
          isMultiSelect: false,
          options: [{ id: 'ok', label: 'OK' }],
          allowWriteIn: false,
        },
      ],
      requestedBy: 'agent-ops',
    });
    expect(autoAllowed.state).toBe('completed');
    expect(service.listRequests(owner, { state: 'pending' }).some((r) => r.id === 'dec-auto-1')).toBe(
      false,
    );

    // Sync createAndPublish rejects auto_allow + execution.required (cannot fake completed without executing).
    expect(() =>
      service.createAndPublish(owner, {
        id: 'dec-auto-exec-sync-reject',
        purpose: 'approval',
        optionSource: 'constrained',
        title: '[AUTO] Sync reject',
        questions: [
          {
            id: 'q-1',
            question: 'Run?',
            isMultiSelect: false,
            options: [{ id: 'approve', label: 'Approve' }],
            allowWriteIn: false,
          },
        ],
        requestedBy: 'agent-ops',
        execution: {
          required: true,
          idempotencyKey: 'decision:org-a:dec-auto-exec-sync-reject',
          executorRef: 'tool:safe.read',
        },
      }),
    ).toThrow(/createAndPublishAsync/);

    const autoExec = await service.createAndPublishAsync(owner, {
      id: 'dec-auto-exec-1',
      purpose: 'approval',
      optionSource: 'constrained',
      title: '[AUTO] Safe exec',
      questions: [
        {
          id: 'q-1',
          question: 'Run?',
          isMultiSelect: false,
          options: [{ id: 'approve', label: 'Approve' }],
          allowWriteIn: false,
        },
      ],
      requestedBy: 'agent-ops',
      execution: {
        required: true,
        idempotencyKey: 'decision:org-a:dec-auto-exec-1',
        executorRef: 'tool:safe.read',
      },
    });
    expect(autoEffects).toBe(1);
    expect(autoExec.state).toBe('completed');
    expect(
      eventBus.list(owner.orgId).filter((e) => e.decisionId === 'dec-auto-exec-1').map((e) => e.type),
    ).toEqual(['decision.requested', 'decision.answered', 'decision.executing', 'decision.completed']);
  });

  it('leaves no persisted request, receipt or event when sync auto_allow + execution.required is rejected', () => {
    const store = new InMemoryDecisionStore();
    const eventBus = new DecisionEventBus(store, () => 5_000);
    const policyEngine = new DecisionPolicyEngine([
      {
        id: 'allow-read-only',
        matches: ({ candidate }) => candidate.title.startsWith('[AUTO]'),
        outcome: 'auto_allow',
        reason: 'Low-risk read-only check',
      },
    ]);
    const service = new DecisionService({ store, eventBus, policyEngine, now: () => 5_000 });
    const owner = actor('alice', 'org-a', 'owner');

    expect(() =>
      service.createAndPublish(owner, {
        id: 'dec-auto-sync-orphan',
        purpose: 'approval',
        optionSource: 'constrained',
        title: '[AUTO] Orphan check',
        questions: [
          {
            id: 'q-1',
            question: 'Run?',
            isMultiSelect: false,
            options: [{ id: 'approve', label: 'Approve' }],
            allowWriteIn: false,
          },
        ],
        requestedBy: 'agent-ops',
        execution: {
          required: true,
          idempotencyKey: 'decision:org-a:dec-auto-sync-orphan',
          executorRef: 'tool:safe.read',
        },
      }),
    ).toThrow(/createAndPublishAsync/);

    expect(service.listRequests(owner)).toHaveLength(0);
    expect(eventBus.list(owner.orgId)).toHaveLength(0);
    expect(store.getRequest(owner.orgId, 'dec-auto-sync-orphan')).toBeNull();

    // The rejected id stays usable: a retry through the supported async path succeeds.
    const retried = service.createAndPublish(owner, {
      id: 'dec-auto-sync-orphan',
      purpose: 'clarification',
      optionSource: 'authored',
      title: 'Retry without auto_allow',
      questions: [
        {
          id: 'q-1',
          question: 'Retry?',
          isMultiSelect: false,
          options: [{ id: 'ok', label: 'OK' }],
          allowWriteIn: false,
        },
      ],
      requestedBy: 'agent-ops',
    });
    expect(retried.state).toBe('pending');
  });
});
