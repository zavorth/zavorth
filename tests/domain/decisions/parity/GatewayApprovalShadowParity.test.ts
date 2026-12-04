import { describe, expect, it } from '@jest/globals';
import type { MessageId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import { DecisionExecutor } from '../../../../src/domain/decisions/application/DecisionExecutor.js';
import { DecisionPolicyEngine } from '../../../../src/domain/decisions/application/DecisionPolicyEngine.js';
import { formatDecisionStateLabel } from '../../../../src/domain/decisions/application/DecisionProjection.js';
import { DecisionService } from '../../../../src/domain/decisions/application/DecisionService.js';
import { DecisionEventBus } from '../../../../src/domain/decisions/infrastructure/DecisionEventBus.js';
import { InMemoryDecisionStore } from '../../../../src/domain/decisions/infrastructure/InMemoryDecisionStore.js';
import {
  ApprovalPreExecutionError,
  GatewayConversationApprovalService,
} from '../../../../src/domain/gateway/application/GatewayConversationApprovalService.js';
import { GatewayConversationRealtimeService } from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import {
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import type {
  GatewayConnectionState,
  GatewayControlSocketDeps,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';

function ctx(
  userId: string,
  orgId: string,
  orgRole: 'owner' | 'admin' | 'member' = 'owner',
): ConversationAuthContext {
  return { userId: userId as UserId, orgId: orgId as OrgId, orgRole, roles: [] };
}

describe('Phase 2 — GatewayConversationApprovalService Facade <-> DecisionService Single Source of Truth & Parity', () => {
  it('uses DecisionService as single source of truth, delivers legacy actionPayload to executor, emits unified stream, and prevents legacy divergence', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const receivedPayloads: Array<Readonly<Record<string, unknown>>> = [];
    const realtimeEvents: Array<{ type: string; payload: Readonly<Record<string, unknown>> }> = [];

    const approvals = new GatewayConversationApprovalService(conv, realtime, {
      actionExecutor: {
        async execute(approval) {
          if (!approval.actionPayload) {
            throw new Error('Expected the legacy action payload to reach the executor.');
          }
          receivedPayloads.push(approval.actionPayload);
          return { outcome: 'succeeded' };
        },
      },
    });
    const alice = ctx('alice', 'org-acme', 'owner');
    const channel = conv.createChannel(alice, { name: 'ops', visibility: 'public' });
    const subId = realtime.connect(alice, (evt) => {
      realtimeEvents.push({ type: evt.type, payload: evt.payload });
    });
    realtime.subscribeChannel(subId, channel.id);

    // 1. Approved + succeeded with legacy actionPayload flowing to executor
    const req1 = approvals.requestApproval(alice, {
      id: 'apr-parity-1',
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'deploy.prod',
      actionPayload: { build: 10, target: 'prod-eu' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      expiresInMs: 60_000,
    });

    const decisionPending = approvals.decisions.getRequest(alice, req1.id);
    expect(decisionPending.state).toBe('pending');
    expect(req1.stateLabel).toBe(formatDecisionStateLabel('pending'));
    expect(decisionPending.orgId).toBe(req1.orgId);
    expect(decisionPending.conversationId).toBe(req1.conversationId);
    expect(decisionPending.requestedBy).toBe(req1.requestedBy);
    expect(decisionPending.approvers?.people).toEqual([req1.requestedTo]);
    expect(decisionPending.expiresAt).toBe(req1.expiresAt);
    expect(decisionPending.optionSource).toBe('constrained');
    expect(decisionPending.questions[0]?.options.map((o) => o.id)).toEqual(['approve', 'reject']);

    const done1 = await approvals.decideApproval(alice, {
      approvalId: req1.id,
      decision: 'approve',
    });
    expect(receivedPayloads).toEqual([{ build: 10, target: 'prod-eu' }]);
    expect(done1.actionPayload).toEqual({ build: 10, target: 'prod-eu' });
    expect(done1.executionStatus).toBe('succeeded');

    const decisionDone1 = approvals.decisions.getRequest(alice, req1.id);
    expect(decisionDone1.state).toBe('completed');
    expect(decisionDone1.answers[0]?.answeredBy).toBe(done1.decidedBy);
    expect(decisionDone1.receipts.length).toBeGreaterThanOrEqual(3);

    // Unified realtime stream received both canonical decision.* and compatible approval.* events.
    const eventTypes = realtimeEvents.map((e) => e.type);
    expect(eventTypes).toContain('decision.requested');
    expect(eventTypes).toContain('decision.answered');
    expect(eventTypes).toContain('decision.completed');
    expect(eventTypes).toContain('approval.requested');
    expect(eventTypes).toContain('approval.decided');
    const requestedEvt = realtimeEvents.find((e) => e.type === 'approval.requested');
    const decidedEvt = realtimeEvents.find((e) => e.type === 'approval.decided');
    expect(requestedEvt?.payload.stateLabel).toBe(formatDecisionStateLabel('pending'));
    expect(decidedEvt?.payload.stateLabel).toBe(formatDecisionStateLabel('completed'));

    // Legacy store tampering CANNOT cause divergence because DecisionService is the authority.
    conv.store.saveApproval({ ...done1, status: 'pending', executionStatus: 'not_started' });
    const listed = approvals.listApprovals(alice, channel.id);
    expect(listed.find((a) => a.id === req1.id)?.executionStatus).toBe('succeeded');
    expect(listed.find((a) => a.id === req1.id)?.status).toBe('approved');
    expect(listed.find((a) => a.id === req1.id)?.stateLabel).toBe(
      formatDecisionStateLabel('completed'),
    );

    // 2. Rejected -> denied
    const req2 = approvals.requestApproval(alice, {
      id: 'apr-parity-2',
      conversationId: channel.id,
      messageId: 'm-2' as MessageId,
      action: 'db.drop',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });
    const rejected2 = await approvals.decideApproval(alice, {
      approvalId: req2.id,
      decision: 'reject',
    });
    expect(rejected2.status).toBe('rejected');
    expect(approvals.decisions.getRequest(alice, req2.id).state).toBe('denied');

    // 3. ApprovalPreExecutionError -> failed
    const req3 = approvals.requestApproval(alice, {
      id: 'apr-parity-3',
      conversationId: channel.id,
      messageId: 'm-3' as MessageId,
      action: 'pre.fail',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {
        throw new ApprovalPreExecutionError('Precheck failed');
      },
    });
    await expect(
      approvals.decideApproval(alice, { approvalId: req3.id, decision: 'approve' }),
    ).rejects.toThrow(ApprovalPreExecutionError);
    expect(approvals.decisions.getRequest(alice, req3.id).state).toBe('failed');

    // 4. Generic timeout -> unknown/uncertain -> reconcile -> completed
    let sideEffects = 0;
    const req4 = approvals.requestApproval(alice, {
      id: 'apr-parity-4',
      conversationId: channel.id,
      messageId: 'm-4' as MessageId,
      action: 'remote.call',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {
        sideEffects += 1;
        throw new Error('ETIMEDOUT');
      },
    });
    await expect(
      approvals.decideApproval(alice, { approvalId: req4.id, decision: 'approve' }),
    ).rejects.toThrow('ETIMEDOUT');
    expect(sideEffects).toBe(1);
    expect(approvals.decisions.getRequest(alice, req4.id).state).toBe('uncertain');

    const reconciled4 = approvals.reconcileExecution(alice, {
      approvalId: req4.id,
      outcome: 'succeeded',
    });
    expect(reconciled4.executionStatus).toBe('succeeded');
    expect(reconciled4.stateLabel).toBe(formatDecisionStateLabel('completed'));
    expect(approvals.decisions.getRequest(alice, req4.id).state).toBe('completed');
  });

  it('does not let a rejected duplicate ID overwrite the original executable action metadata', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const receivedPayloads: Array<Readonly<Record<string, unknown>>> = [];
    const approvals = new GatewayConversationApprovalService(conv, realtime, {
      actionExecutor: {
        async execute(approval) {
          receivedPayloads.push(approval.actionPayload ?? {});
          return { outcome: 'succeeded' };
        },
      },
    });
    const alice = ctx('alice', 'org-acme', 'owner');
    const channel = conv.createChannel(alice, { name: 'duplicates', visibility: 'public' });
    const original = approvals.requestApproval(alice, {
      id: 'apr-duplicate',
      conversationId: channel.id,
      messageId: 'm-original' as MessageId,
      action: 'deploy.prod',
      actionPayload: { target: 'original' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });

    expect(() => approvals.requestApproval(alice, {
      id: original.id,
      conversationId: channel.id,
      messageId: 'm-duplicate' as MessageId,
      action: 'deploy.prod',
      actionPayload: { target: 'duplicate' },
      requestedBy: 'agent-other',
      requestedTo: alice.userId,
    })).toThrow(/already exists/i);

    await approvals.decideApproval(alice, { approvalId: original.id, decision: 'approve' });
    expect(receivedPayloads).toEqual([{ target: 'original' }]);
  });

  it('projects conversation approvals for the viewer surface without changing the legacy list contract', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-acme', 'owner');
    const channel = conv.createChannel(alice, { name: 'projection', visibility: 'public' });
    const pending = approvals.requestApproval(alice, {
      id: 'apr-projected-1',
      conversationId: channel.id,
      messageId: 'm-projected-1' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });
    const deps = {
      conversationService: conv,
      realtimeService: realtime,
      conversationApprovalService: approvals,
      getAuthContext: () => alice,
    } as unknown as GatewayControlSocketDeps;
    const connState = { sessionId: 's-projection' } as unknown as GatewayConnectionState;
    const responses: Array<Record<string, unknown>> = [];

    for (const [requestId, surface] of [['req-legacy', undefined], ['req-desktop', 'desktop'], ['req-plain', 'plain']] as const) {
      await handleGatewayControlSocketMessage({
        rawMessage: JSON.stringify({
          id: requestId,
          method: 'conversation.approval.list',
          params: { conversationId: channel.id, ...(surface ? { surface } : {}) },
        }),
        state: connState,
        deps,
        activateSession: async () => {},
        sendResponse: (_id, payload) => responses.push(payload as Record<string, unknown>),
        sendError: (_id, code, message) => {
          throw new Error(`${code}: ${message}`);
        },
      });
    }

    expect(responses[0]).not.toHaveProperty('presentations');
    for (const [index, surface, usedNativeButtons] of [
      [1, 'desktop', true],
      [2, 'plain', false],
    ] as const) {
      const payload = responses[index] as {
        approvals: Array<{ id: string }>;
        presentations: Array<{
          approvalId: string;
          card: { id: string };
          projection: { profileId?: string; usedNativeButtons: boolean };
        }>;
      };
      expect(payload.approvals.map((approval) => approval.id)).toContain(pending.id);
      const presentation = payload.presentations.find((item) => item.approvalId === pending.id);
      expect(presentation?.card.id).toBe(pending.id);
      expect(presentation?.projection.profileId).toBe(surface);
      expect(presentation?.projection.usedNativeButtons).toBe(usedNativeButtons);
    }
  });

  it('enforces the binary approval boundary through RPC and marks only facade-owned realtime events', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-acme', 'owner');
    const channel = conv.createChannel(alice, { name: 'binary-rpc-boundary', visibility: 'public' });
    const realtimeEvents: Array<{ type: string; payload: Readonly<Record<string, unknown>> }> = [];
    const subscriptionId = realtime.connect(alice, (event) => {
      realtimeEvents.push({ type: event.type, payload: event.payload });
    });
    realtime.subscribeChannel(subscriptionId, channel.id);

    const binary = approvals.requestApproval(alice, {
      id: 'apr-rpc-binary',
      conversationId: channel.id,
      messageId: 'm-rpc-binary' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });
    const question = {
      id: 'approval',
      question: 'Approve deployment?',
      isMultiSelect: false,
      options: [
        { id: 'approve', label: 'Approve' },
        { id: 'reject', label: 'Reject' },
      ],
      allowWriteIn: false,
    } as const;
    for (const input of [
      {
        id: 'dec-rpc-clarification',
        purpose: 'clarification',
        questions: [{ ...question, id: 'clarification' }],
      },
      {
        id: 'dec-rpc-multi-question',
        purpose: 'approval',
        questions: [question, { ...question, id: 'approval-target' }],
      },
    ] as const) {
      approvals.decisions.createAndPublish(alice, {
        id: input.id,
        conversationId: channel.id,
        correlationId: `rpc-boundary:${input.id}`,
        purpose: input.purpose,
        optionSource: 'authored',
        title: input.id,
        questions: input.questions,
        requestedBy: 'agent-ops',
        approvers: { people: [alice.userId] },
        scope: 'once',
        riskLevel: 'low',
        ownerOnly: false,
        expiresAt: null,
        revision: 1,
        priority: 0,
      });
    }

    const deps = {
      conversationService: conv,
      realtimeService: realtime,
      conversationApprovalService: approvals,
      getAuthContext: () => alice,
    } as unknown as GatewayControlSocketDeps;
    const connState = { sessionId: 's-rpc-boundary' } as unknown as GatewayConnectionState;
    const responses: Array<{ id: string | null; payload: unknown }> = [];
    const errors: Array<{ id: string | null; code: string }> = [];
    const dispatch = async (id: string, method: string, params: Record<string, unknown>) => {
      await handleGatewayControlSocketMessage({
        rawMessage: JSON.stringify({ id, method, params }),
        state: connState,
        deps,
        activateSession: async () => {},
        sendResponse: (responseId, payload) => responses.push({ id: responseId, payload }),
        sendError: (errorId, code) => errors.push({ id: errorId, code }),
      });
    };

    await dispatch('req-binary-list', 'conversation.approval.list', {
      conversationId: channel.id,
      surface: 'desktop',
    });
    const list = responses[0]?.payload as {
      approvals: Array<{ id: string }>;
      presentations: Array<{ approvalId: string }>;
    };
    expect(list.approvals.map((approval) => approval.id)).toEqual([binary.id]);
    expect(list.presentations.map((presentation) => presentation.approvalId)).toEqual([binary.id]);

    for (const decisionId of ['dec-rpc-clarification', 'dec-rpc-multi-question']) {
      await dispatch(`req-decide-${decisionId}`, 'conversation.approval.decide', {
        approvalId: decisionId,
        decision: 'approve',
      });
      await dispatch(`req-reconcile-${decisionId}`, 'conversation.approval.reconcile', {
        approvalId: decisionId,
        outcome: 'succeeded',
      });
      expect(approvals.decisions.getRequest(alice, decisionId).state).toBe('pending');
    }
    expect(errors).toEqual([
      { id: 'req-decide-dec-rpc-clarification', code: 'not_found' },
      { id: 'req-reconcile-dec-rpc-clarification', code: 'not_found' },
      { id: 'req-decide-dec-rpc-multi-question', code: 'not_found' },
      { id: 'req-reconcile-dec-rpc-multi-question', code: 'not_found' },
    ]);
    expect(responses).toHaveLength(1);

    const requestedEvents = realtimeEvents.filter((event) => event.type === 'decision.requested');
    expect(requestedEvents.find((event) => event.payload.decisionId === binary.id)?.payload.conversationApproval).toBe(true);
    for (const decisionId of ['dec-rpc-clarification', 'dec-rpc-multi-question']) {
      expect(requestedEvents.find((event) => event.payload.decisionId === decisionId)?.payload.conversationApproval).toBe(false);
    }
  });

  it('supports auto_allow policy via requestApprovalAsync with real execution and blocks decision.answer from stranding execution-backed approvals', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-acme', 'owner');
    const channel = conv.createChannel(alice, { name: 'auto-and-rpc', visibility: 'public' });

    const store = new InMemoryDecisionStore();
    const eventBus = new DecisionEventBus(store);
    const policyEngine = new DecisionPolicyEngine([
      {
        id: 'auto-ops',
        matches: ({ candidate }) => candidate.title.startsWith('[AUTO]'),
        outcome: 'auto_allow',
        reason: 'Trusted ops rule',
      },
    ]);
    const executor = new DecisionExecutor(store, eventBus);
    const decisionService = new DecisionService({ store, eventBus, policyEngine, executor });

    let autoEffects = 0;
    const approvals = new GatewayConversationApprovalService(conv, realtime, {
      decisionService,
      actionExecutor: {
        async execute(approval) {
          if (approval.action.startsWith('[AUTO]')) {
            autoEffects += 1;
          }
          return { outcome: 'succeeded' };
        },
      },
    });

    const autoRecord = await approvals.requestApprovalAsync(alice, {
      id: 'apr-auto-1',
      conversationId: channel.id,
      messageId: 'm-auto' as MessageId,
      action: '[AUTO] restart-worker',
      actionPayload: { worker: 'w-1' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });
    expect(autoEffects).toBe(1);
    expect(autoRecord.executionStatus).toBe('succeeded');
    expect(autoRecord.stateLabel).toBe(formatDecisionStateLabel('completed'));

    // Execution-backed approval cannot be stranded in 'answered' via RPC decision.answer.
    let rpcEffects = 0;
    const pendingReq = approvals.requestApproval(alice, {
      id: 'apr-rpc-guard',
      conversationId: channel.id,
      messageId: 'm-rpc' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {
        rpcEffects += 1;
      },
    });

    const responses: Array<unknown> = [];
    const errors: Array<{ code: string; message: string }> = [];
    const deps = {
      conversationService: conv,
      realtimeService: realtime,
      conversationApprovalService: approvals,
      getAuthContext: () => alice,
    } as unknown as GatewayControlSocketDeps;
    const connState = { sessionId: 's-1' } as unknown as GatewayConnectionState;

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({
        id: 'req-1',
        method: 'decision.answer',
        params: {
          decisionId: pendingReq.id,
          revision: 1,
          answers: [{ questionId: 'approval', selectedOptionIds: ['approve'] }],
        },
      }),
      state: connState,
      deps,
      activateSession: async () => {},
      sendResponse: (_id, payload) => responses.push(payload),
      sendError: (_id, code, message) => errors.push({ code, message }),
    });
    expect(responses).toHaveLength(0);
    expect(errors[0]?.code).toBe('invalid_params');
    expect(approvals.decisions.getRequest(alice, pendingReq.id).state).toBe('pending');
    expect(rpcEffects).toBe(0);

    // Still decidable cleanly via conversation.approval.decide.
    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({
        id: 'req-2',
        method: 'conversation.approval.decide',
        params: { approvalId: pendingReq.id, decision: 'approve' },
      }),
      state: connState,
      deps,
      activateSession: async () => {},
      sendResponse: (_id, payload) => responses.push(payload),
      sendError: (_id, code, message) => errors.push({ code, message }),
    });
    expect(rpcEffects).toBe(1);
    expect(approvals.decisions.getRequest(alice, pendingReq.id).state).toBe('completed');

    // conversation.approval.list returns core stateLabel.
    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({
        id: 'req-3',
        method: 'conversation.approval.list',
        params: { conversationId: channel.id },
      }),
      state: connState,
      deps,
      activateSession: async () => {},
      sendResponse: (_id, payload) => responses.push(payload),
      sendError: (_id, code, message) => errors.push({ code, message }),
    });
    const listPayload = responses[1] as { approvals: Array<{ id: string; stateLabel?: string }> };
    expect(listPayload.approvals.find((a) => a.id === pendingReq.id)?.stateLabel).toBe(
      formatDecisionStateLabel('completed'),
    );
  });
});
