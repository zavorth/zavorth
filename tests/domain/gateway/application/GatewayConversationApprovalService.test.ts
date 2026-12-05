import { describe, expect, it, jest } from '@jest/globals';
import type { MessageId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { GatewayConversationRealtimeService } from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import {
  ApprovalAmbiguousOutcomeError,
  buildApprovalIdempotencyKey,
  GatewayConversationApprovalService,
  type ApprovalExecutionContext,
} from '../../../../src/domain/gateway/application/GatewayConversationApprovalService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';

function ctx(userId: string, orgId: string, orgRole: 'owner' | 'admin' | 'member' = 'member'): ConversationAuthContext {
  return { userId: userId as UserId, orgId: orgId as OrgId, orgRole, roles: [] };
}

describe('Phase 5 — Approvals and human-wait state', () => {
  it('blocks sensitive action until approved, executes once on approval, and is idempotent on double decision', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);

    const alice = ctx('alice', 'org-a', 'owner');
    const unauthorized = ctx('bob', 'org-a', 'member');
    const channel = conv.createChannel(alice, { name: 'deploy', visibility: 'public' });
    conv.joinConversation(unauthorized, channel.id);

    const executeAction = jest.fn(async () => {});
    const record = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'shell.exec: deploy-prod',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: executeAction,
    });

    expect(record.status).toBe('pending');
    expect(record.humanWaiting).toBe(true);
    expect(executeAction).not.toHaveBeenCalled();

    // Unauthorized user cannot decide.
    await expect(
      approvals.decideApproval(unauthorized, { approvalId: record.id, decision: 'approve' }),
    ).rejects.toThrow(GatewayConversationError);
    expect(executeAction).not.toHaveBeenCalled();

    // Authorized user approves -> executes once.
    const approved = await approvals.decideApproval(alice, {
      approvalId: record.id,
      decision: 'approve',
    });
    expect(approved.status).toBe('approved');
    expect(approved.humanWaiting).toBe(false);
    expect(executeAction).toHaveBeenCalledTimes(1);

    // Double approval does not duplicate execution.
    const replay = await approvals.decideApproval(alice, {
      approvalId: record.id,
      decision: 'approve',
    });
    expect(replay.status).toBe('approved');
    expect(executeAction).toHaveBeenCalledTimes(1);

    // Audit trail is complete.
    expect(approvals.listAudit(alice, record.id).map((a) => a.event)).toEqual([
      'approval.requested',
      'approval.approved',
      'approval.executed',
    ]);
  });

  it('uses the real approver context, audits execution only on success, and validates input', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-a', 'owner');
    const bob = ctx('bob', 'org-a', 'member');
    const channel = conv.createChannel(alice, { name: 'guarded', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const seen: ApprovalExecutionContext[] = [];
    const approvals = new GatewayConversationApprovalService(conv, realtime, {
      actionExecutor: {
        execute: async (_record, context) => {
          if (context) seen.push(context);
          return { outcome: 'failed', error: 'boom' };
        },
      },
    });

    const record = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'shell.exec: guarded',
      requestedBy: 'alice',
      requestedTo: bob.userId,
    });

    await expect(
      approvals.decideApproval(bob, { approvalId: record.id, decision: 'approve' }),
    ).rejects.toThrow();

    expect(seen).toHaveLength(1);
    expect(seen[0]?.authContext).toMatchObject({
      userId: 'bob',
      orgId: 'org-a',
      orgRole: 'member',
    });
    expect(seen[0]?.authContext.orgRole).not.toBe('owner');

    const failed = approvals.listApprovals(bob, channel.id).find((a) => a.id === record.id);
    expect(failed?.executionStatus).toBe('failed');
    expect(approvals.listAudit(bob, record.id).map((a) => a.event)).toEqual([
      'approval.requested',
      'approval.approved',
    ]);

    const retried = await approvals.decideApproval(bob, {
      approvalId: record.id,
      decision: 'approve',
      executeAuthorizedAction: async () => ({ outcome: 'succeeded' }),
    });
    expect(retried.executionStatus).toBe('succeeded');
    expect(approvals.listAudit(bob, record.id).filter((a) => a.event === 'approval.executed'))
      .toHaveLength(1);

    await expect(
      approvals.decideApproval(bob, { approvalId: '   ', decision: 'approve' }),
    ).rejects.toThrow(GatewayConversationError);
    await expect(
      approvals.decideApproval(bob, {
        approvalId: record.id,
        decision: 'maybe' as 'approve',
      }),
    ).rejects.toThrow(GatewayConversationError);
  });

  it('never executes on rejection or expiry and preserves pending approvals across restart', async () => {    let now = 1_000;
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:'), now: () => now });
    const realtime = new GatewayConversationRealtimeService(conv, () => now);
    const approvals = new GatewayConversationApprovalService(conv, realtime, () => now);

    const alice = ctx('alice', 'org-a', 'owner');
    const channel = conv.createChannel(alice, { name: 'sec', visibility: 'public' });

    const rejectedAction = jest.fn(async () => {});
    const req1 = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'delete.db',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: rejectedAction,
    });
    const rejected = await approvals.decideApproval(alice, {
      approvalId: req1.id,
      decision: 'reject',
    });
    expect(rejected.status).toBe('rejected');
    expect(rejectedAction).not.toHaveBeenCalled();

    // Pending approval survives snapshot/restart and expires if past TTL.
    const expiredAction = jest.fn(async () => {});
    const req2 = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-2' as MessageId,
      action: 'rotate.keys',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      expiresInMs: 5_000,
      executeAuthorizedAction: expiredAction,
    });

    const snapshot = approvals.exportSnapshot();
    const restarted = new GatewayConversationApprovalService(conv, realtime, () => now, snapshot);
    expect(restarted.listApprovals(alice, channel.id).find((a) => a.id === req2.id)?.humanWaiting).toBe(true);

    now = 10_000;
    await expect(
      restarted.decideApproval(alice, {
        approvalId: req2.id,
        decision: 'approve',
        executeAuthorizedAction: expiredAction,
      }),
    ).rejects.toThrow(GatewayConversationError);
    expect(expiredAction).not.toHaveBeenCalled();
  });

  it('tracks ambiguous unknown execution outcomes, blocks blind retry, and supports idempotencyKey retry and reconciliation', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const events: Array<{ type: string; payload: Readonly<Record<string, unknown>> }> = [];
    const alice = ctx('alice', 'org-a', 'owner');
    const channel = conv.createChannel(alice, { name: 'deploy', visibility: 'public' });
    const subId = realtime.connect(alice, (evt) => events.push({ type: evt.type, payload: evt.payload }));
    realtime.subscribeChannel(subId, channel.id);

    let attempts = 0;
    const observedKeys: string[] = [];
    const approvals = new GatewayConversationApprovalService(conv, realtime, {
      actionExecutor: {
        execute: async (_record, context) => {
          attempts += 1;
          if (context?.idempotencyKey) {
            observedKeys.push(context.idempotencyKey);
          }
          if (attempts === 1) {
            throw new ApprovalAmbiguousOutcomeError('Upstream connection reset after dispatch.');
          }
        },
      },
    });

    const created = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-amb' as MessageId,
      action: 'capability.enable',
      actionPayload: { capabilityId: 'browser-control' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });

    await expect(
      approvals.decideApproval(alice, { approvalId: created.id, decision: 'approve' }),
    ).rejects.toThrow(ApprovalAmbiguousOutcomeError);

    const unknownRecord = approvals.listApprovals(alice, channel.id)[0]!;
    expect(unknownRecord.status).toBe('approved');
    expect(unknownRecord.humanWaiting).toBe(false);
    expect(unknownRecord.executionStatus).toBe('unknown');
    expect(unknownRecord.executedAt).toBeNull();
    expect(approvals.listAudit(alice, created.id).map((a) => a.event)).toEqual([
      'approval.requested',
      'approval.approved',
    ]);
    expect(events.some((e) => e.type === 'approval.decided' && e.payload.executionStatus === 'unknown')).toBe(true);

    // Blind retry without canonical idempotencyKey must NOT re-run side effect.
    await expect(
      approvals.decideApproval(alice, { approvalId: created.id, decision: 'approve' }),
    ).rejects.toMatchObject({ code: 'pending' });
    expect(attempts).toBe(1);

    // Explicit retry with canonical idempotencyKey re-executes safely and succeeds.
    const canonicalKey = buildApprovalIdempotencyKey(unknownRecord);
    const retried = await approvals.decideApproval(alice, {
      approvalId: created.id,
      decision: 'approve',
      idempotencyKey: canonicalKey,
    });
    expect(retried.executionStatus).toBe('succeeded');
    expect(retried.executedAt).not.toBeNull();
    expect(attempts).toBe(2);
    expect(observedKeys).toEqual([canonicalKey, canonicalKey]);

    // Also verify explicit out-of-band reconciliation transitions unknown -> succeeded.
    const created2 = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-amb-2' as MessageId,
      action: 'capability.enable',
      actionPayload: { capabilityId: 'browser-control' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {
        throw new ApprovalAmbiguousOutcomeError('Timeout after possible side effect.');
      },
    });
    await expect(approvals.decideApproval(alice, { approvalId: created2.id, decision: 'approve' })).rejects.toThrow();
    const reconciled = approvals.reconcileExecution(alice, {
      approvalId: created2.id,
      outcome: 'succeeded',
    });
    expect(reconciled.executionStatus).toBe('succeeded');
    expect(reconciled.executedAt).not.toBeNull();
  });

  it('fails closed to unknown on generic timeout/Error after a side effect and blocks blind retry', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);

    const alice = ctx('alice', 'org-a', 'owner');
    const channel = conv.createChannel(alice, { name: 'deploy-timeout', visibility: 'public' });

    let sideEffects = 0;
    const created = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-timeout-1' as MessageId,
      action: 'shell.exec',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {
        sideEffects += 1;
        throw new Error('ETIMEDOUT after side effect');
      },
    });

    await expect(
      approvals.decideApproval(alice, { approvalId: created.id, decision: 'approve' }),
    ).rejects.toThrow('ETIMEDOUT after side effect');

    const afterFailure = approvals.listApprovals(alice, channel.id).find((a) => a.id === created.id);
    expect(afterFailure?.executionStatus).toBe('unknown');
    expect(sideEffects).toBe(1);

    await expect(
      approvals.decideApproval(alice, { approvalId: created.id, decision: 'approve' }),
    ).rejects.toThrow(/unknown/i);
    expect(sideEffects).toBe(1);
  });

  it('checks approver authorization before idempotent returns and reconciliation pre-checks', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-a', 'owner');
    const bob = ctx('bob', 'org-a', 'member');
    const channel = conv.createChannel(alice, { name: 'auth-order', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const created = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-auth-order' as MessageId,
      action: 'shell.exec: ordered',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      executeAuthorizedAction: async () => {},
    });

    // Authorization must run before the pending pre-check so an outsider cannot
    // learn the approval state from a conflict error.
    expect(() => approvals.reconcileExecution(bob, {
      approvalId: created.id,
      outcome: 'succeeded',
    })).toThrow(expect.objectContaining({ code: 'forbidden' }));

    await approvals.decideApproval(alice, { approvalId: created.id, decision: 'approve' });

    // Idempotent early returns are only for authorized approvers.
    await expect(approvals.decideApproval(bob, {
      approvalId: created.id,
      decision: 'approve',
    })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(approvals.decideApproval(bob, {
      approvalId: created.id,
      decision: 'reject',
    })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('redacts the action payload from readers who cannot decide the approval', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-a', 'owner');
    const bob = ctx('bob', 'org-a', 'member');
    const channel = conv.createChannel(alice, { name: 'payload-visibility', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const created = approvals.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-payload' as MessageId,
      action: 'shell.exec: redacted',
      actionPayload: { command: 'rotate-secret', secret: 's3cr3t' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });

    const asApprover = approvals.listApprovals(alice, channel.id).find((a) => a.id === created.id);
    expect(asApprover?.actionPayload).toEqual({ command: 'rotate-secret', secret: 's3cr3t' });

    const asReader = approvals.listApprovals(bob, channel.id).find((a) => a.id === created.id);
    expect(asReader).toBeDefined();
    expect(asReader?.actionPayload).toBeUndefined();

    const surface = approvals.listApprovalsForSurface(bob, channel.id, 'desktop');
    expect(surface.approvals.find((a) => a.id === created.id)?.actionPayload).toBeUndefined();
  });

  it('rejects non-positive expiry values before reserving an approval id', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-a', 'owner');
    const channel = conv.createChannel(alice, { name: 'expiry-validation', visibility: 'public' });
    const base = {
      conversationId: channel.id,
      messageId: 'm-expiry' as MessageId,
      action: 'deploy',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    };

    expect(() => approvals.requestApproval(alice, { ...base, expiresInMs: -1 }))
      .toThrow(expect.objectContaining({ code: 'invalid_params' }));
    await expect(approvals.requestApprovalAsync(alice, { ...base, expiresInMs: 0 }))
      .rejects.toMatchObject({ code: 'invalid_params' });
  });

  it('keeps non-binary decisions out of every legacy approval path without deleting them from the decision core', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const approvals = new GatewayConversationApprovalService(conv, realtime);
    const alice = ctx('alice', 'org-a', 'owner');
    const channel = conv.createChannel(alice, { name: 'decision-boundary', visibility: 'public' });
    const binary = approvals.requestApproval(alice, {
      id: 'apr-binary-only',
      conversationId: channel.id,
      messageId: 'm-binary' as MessageId,
      action: 'deploy.prod',
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });

    const sharedQuestion = {
      isMultiSelect: false,
      options: [
        { id: 'approve', label: 'Approve' },
        { id: 'reject', label: 'Reject' },
      ],
      allowWriteIn: false,
    } as const;
    for (const input of [
      {
        id: 'dec-clarification',
        purpose: 'clarification',
        questions: [{ ...sharedQuestion, id: 'clarification', question: 'Which environment?' }],
      },
      {
        id: 'dec-multi-question-approval-purpose',
        purpose: 'approval',
        questions: [
          { ...sharedQuestion, id: 'approval', question: 'Approve deployment?' },
          { ...sharedQuestion, id: 'approval-target', question: 'Approve target?' },
        ],
      },
    ] as const) {
      approvals.decisions.createAndPublish(alice, {
        id: input.id,
        conversationId: channel.id,
        correlationId: `boundary:${input.id}`,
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

    expect(approvals.listApprovals(alice, channel.id).map((approval) => approval.id)).toEqual([
      binary.id,
    ]);
    const projected = approvals.listApprovalsForSurface(alice, channel.id, 'desktop');
    expect(projected.approvals.map((approval) => approval.id)).toEqual([binary.id]);
    expect(projected.presentations.map((presentation) => presentation.approvalId)).toEqual([
      binary.id,
    ]);

    for (const decisionId of ['dec-clarification', 'dec-multi-question-approval-purpose']) {
      await expect(
        approvals.decideApproval(alice, { approvalId: decisionId, decision: 'approve' }),
      ).rejects.toMatchObject({ code: 'not_found' });
      expect(() => approvals.reconcileExecution(alice, {
        approvalId: decisionId,
        outcome: 'succeeded',
      })).toThrow(expect.objectContaining({ code: 'not_found' }));
      expect(() => approvals.listAudit(alice, decisionId)).toThrow(
        expect.objectContaining({ code: 'not_found' }),
      );
      expect(approvals.decisions.getRequest(alice, decisionId).state).toBe('pending');
    }
  });
});
