import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type {
  ClientId,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { GatewayConversationRealtimeService } from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import {
  ApprovalAmbiguousOutcomeError,
  ApprovalPreExecutionError,
  GatewayConversationApprovalService,
} from '../../../../src/domain/gateway/application/GatewayConversationApprovalService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import type { GatewayControlSocketDeps } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';
import { WebAppRouteDepsFactoryService } from '../../../../src/domain/surface/presentation/web-app/WebAppRouteDepsFactoryService.js';

const tempDirs: string[] = [];
const stores: SqliteGatewayConversationStore[] = [];

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of tempDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-host-conv-'));
  tempDirs.push(dir);
  return path.join(dir, 'host-conversations.sqlite');
}

function ctx(userId: string, orgId: string): ConversationAuthContext {
  return { userId: userId as UserId, orgId: orgId as OrgId, orgRole: 'owner', roles: [] };
}

describe('Audit Fixes — Host SQLite persistence, real auth, and approval restart execution', () => {
  it('reconciles a completed clientId as found_completed after full host SQLite restart', async () => {
    const dbPath = tempDbPath();
    const alice = ctx('alice', 'org-prod');
    const clientId = 'client-survives-restart' as ClientId;

    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    const service1 = new GatewayConversationService({ store: store1 });
    const channel = service1.createChannel(alice, { name: 'general', visibility: 'public' });

    await service1.sendMessage(
      alice,
      { conversationId: channel.id, clientId, body: 'durable host message' },
      async () => ({ messageId: 'm-host-1' }),
    );
    store1.close();

    // Simulate brand new host process reopening the SQLite database.
    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const service2 = new GatewayConversationService({ store: store2 });

    expect(service2.reconcileSubmission(alice, clientId)).toEqual({
      status: 'found_completed',
      result: { messageId: 'm-host-1' },
    });
    expect(service2.listConversations(alice).map((c) => c.id)).toEqual([channel.id]);
  });

  it('rejects unauthenticated control socket conversation calls instead of falling back to org-personal owner', async () => {
    const errors: Array<{ code: string; message: string }> = [];
    const deps = {
      getUserId: () => null,
      processChatSend: async () => ({ ok: true }),
    } as unknown as GatewayControlSocketDeps;

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ id: 'req-1', method: 'conversation.list', params: {} }),
      state: { sessionId: 's1', heartbeat: null, unsubscribe: null, controlPlane: null },
      deps,
      activateSession: async () => {},
      sendResponse: () => {},
      sendError: (_id, code, message) => errors.push({ code, message }),
      sendEvent: () => {},
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('forbidden');
  });

  it('persists executable approval intent across host restart and executes it on approval', async () => {
    const dbPath = tempDbPath();
    const alice = ctx('alice', 'org-prod');

    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    const conv1 = new GatewayConversationService({ store: store1 });
    const rt1 = new GatewayConversationRealtimeService(conv1);
    const apr1 = new GatewayConversationApprovalService(conv1, rt1);

    const channel = conv1.createChannel(alice, { name: 'deploy', visibility: 'public' });
    const created = apr1.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'shell.exec',
      actionPayload: { command: 'deploy-prod', env: 'production' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
    });
    store1.close();

    // Restart host with durable store and an actionExecutor.
    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const conv2 = new GatewayConversationService({ store: store2 });
    const rt2 = new GatewayConversationRealtimeService(conv2);
    const executedPayloads: unknown[] = [];
    const apr2 = new GatewayConversationApprovalService(conv2, rt2, {
      actionExecutor: {
        execute: async (record) => {
          executedPayloads.push(record.actionPayload);
        },
      },
    });

    const decided = await apr2.decideApproval(alice, {
      approvalId: created.id,
      decision: 'approve',
    });

    expect(decided.status).toBe('approved');
    expect(decided.humanWaiting).toBe(false);
    expect(decided.executionStatus).toBe('succeeded');
    expect(decided.executedAt).not.toBeNull();
    expect(executedPayloads).toEqual([{ command: 'deploy-prod', env: 'production' }]);
  });

  it('preserves ambiguous delivery errors as indeterminate and prevents duplicate side effects', async () => {
    const dbPath = tempDbPath();
    const alice = ctx('alice', 'org-prod');
    const clientId = 'client-ambiguous-1' as ClientId;

    const store = new SqliteGatewayConversationStore(dbPath);
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const channel = service.createChannel(alice, { name: 'general', visibility: 'public' });

    let sideEffects = 0;
    await expect(
      service.sendMessage(
        alice,
        { conversationId: channel.id, clientId, body: 'once' },
        async () => {
          sideEffects += 1;
          throw new Error('network drop after side effect');
        },
      ),
    ).rejects.toThrow('network drop after side effect');

    expect(sideEffects).toBe(1);
    expect(service.reconcileSubmission(alice, clientId)).toEqual({
      status: 'indeterminate',
      reason: 'network drop after side effect',
    });

    // Blind retry with same clientId must NOT re-run the side effect.
    await expect(
      service.sendMessage(
        alice,
        { conversationId: channel.id, clientId, body: 'once' },
        async () => {
          sideEffects += 1;
          return { ok: true };
        },
      ),
    ).rejects.toMatchObject({ code: 'pending' });
    expect(sideEffects).toBe(1);
  });

  it('resumes failed approval execution on retry and stays idempotent once succeeded', async () => {
    const dbPath = tempDbPath();
    const alice = ctx('alice', 'org-prod');
    const store = new SqliteGatewayConversationStore(dbPath);
    stores.push(store);
    const conv = new GatewayConversationService({ store });
    const rt = new GatewayConversationRealtimeService(conv);

    let attempts = 0;
    const apr = new GatewayConversationApprovalService(conv, rt, {
      actionExecutor: {
        execute: async () => {
          attempts += 1;
          if (attempts === 1) {
            throw new ApprovalPreExecutionError('pre-execution validation failure');
          }
        },
      },
    });

    const channel = conv.createChannel(alice, { name: 'ops', visibility: 'public' });
    const created = apr.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-1' as MessageId,
      action: 'deploy',
      requestedBy: 'agent',
      requestedTo: alice.userId,
    });

    // First approve: decision recorded, pre-execution failure is safe to retry.
    await expect(apr.decideApproval(alice, { approvalId: created.id, decision: 'approve' })).rejects.toThrow(
      'pre-execution validation failure',
    );
    const afterFailure = apr.listApprovals(alice, channel.id)[0]!;
    expect(afterFailure.status).toBe('approved');
    expect(afterFailure.executionStatus).toBe('failed');
    expect(afterFailure.executedAt).toBeNull();

    // Retry approve: resumes execution and succeeds.
    const afterRetry = await apr.decideApproval(alice, { approvalId: created.id, decision: 'approve' });
    expect(afterRetry.executionStatus).toBe('succeeded');
    expect(afterRetry.executedAt).not.toBeNull();
    expect(attempts).toBe(2);

    // Third approve: idempotent, no extra execution.
    await apr.decideApproval(alice, { approvalId: created.id, decision: 'approve' });
    expect(attempts).toBe(2);
  });

  it('marks ambiguous approval execution failures as unknown, blocks blind retry, and resolves via reconcileExecution', async () => {
    const dbPath = tempDbPath();
    const alice = ctx('alice', 'org-prod');
    const store = new SqliteGatewayConversationStore(dbPath);
    stores.push(store);
    const conv = new GatewayConversationService({ store });
    const rt = new GatewayConversationRealtimeService(conv);

    let attempts = 0;
    const apr = new GatewayConversationApprovalService(conv, rt, {
      actionExecutor: {
        execute: async () => {
          attempts += 1;
          throw new ApprovalAmbiguousOutcomeError('upstream timeout after possible side effect');
        },
      },
    });

    const channel = conv.createChannel(alice, { name: 'ops-ambig', visibility: 'public' });
    const created = apr.requestApproval(alice, {
      conversationId: channel.id,
      messageId: 'm-ambig' as MessageId,
      action: 'deploy',
      requestedBy: 'agent',
      requestedTo: alice.userId,
    });

    await expect(apr.decideApproval(alice, { approvalId: created.id, decision: 'approve' })).rejects.toThrow(
      'upstream timeout after possible side effect',
    );
    const afterAmbiguous = apr.listApprovals(alice, channel.id)[0]!;
    expect(afterAmbiguous.status).toBe('approved');
    expect(afterAmbiguous.executionStatus).toBe('unknown');
    expect(afterAmbiguous.executedAt).toBeNull();

    // Blind retry must be blocked without re-executing actionFn.
    await expect(apr.decideApproval(alice, { approvalId: created.id, decision: 'approve' })).rejects.toMatchObject({
      code: 'pending',
    });
    expect(attempts).toBe(1);

    // Explicit reconciliation resolves unknown state cleanly.
    const reconciled = apr.reconcileExecution(alice, {
      approvalId: created.id,
      outcome: 'succeeded',
    });
    expect(reconciled.executionStatus).toBe('succeeded');
    expect(reconciled.executedAt).not.toBeNull();
  });

  it('shares a single conversation/realtime/thread/approval graph across buildGatewayControlSocketDeps calls and executes default chat.send via executeCanonicalChatSend', async () => {
    const dbPath = tempDbPath();
    const executeCanonicalChatSend = jest.fn(async (body: Record<string, unknown>) => ({
      ok: true,
      sessionId: body.sessionId,
      message: body.message,
    }));

    const factory = new WebAppRouteDepsFactoryService({
      conversationDbPath: dbPath,
      localOwnerMode: false,
      ownerUserIds: ['alice'],
      operations: {},
      runtimeServices: {},
      getRuntime: () => ({ webUserId: 'alice' }),
      getRealtime: () => ({
        createSession: () => 'web-1',
        getChatId: (sid: string) => `web:${sid}`,
        ensureSession: () => {},
        captureBaseline: async () => {},
        subscribe: () => () => {},
      }),
      getSharedSurfaceCommandService: () => null,
      getConversationService: () => ({
        processChatSend: jest.fn(),
        createWebContext: jest.fn(),
        getComposerCatalog: jest.fn(),
      }),
      runtimeContext: {
        resolveSessionId: () => 'web-1',
        buildMemoryPlaneSnapshot: async () => ({}),
        buildLayeredMemoryStatus: async () => ({}),
        buildLearningPlaneStatus: async () => ({}),
        buildLearningPlaneSnapshot: async () => ({}),
        buildLearningPlaneMetrics: async () => ({}),
        executeLearningPlaneAction: async () => ({}),
        searchLayeredMemory: async () => ({}),
        readLayeredMemoryProcedures: async () => ({}),
        readLayeredMemoryMetrics: async () => ({}),
        previewHybridMemoryRecall: async () => ({}),
        listHybridMemorySources: async () => ({}),
        buildOpsQuality: async () => ({}),
        buildSessionPlaneSnapshot: async () => ({}),
        buildSessionPlaneStatusSummary: async () => ({}),
        resolveSessionIdFromPermission: () => 'web-1',
        resolveSessionIdFromTask: () => 'web-1',
        openEventStream: () => {},
        writeJson: () => {},
        readJsonBody: async () => ({}),
        getGatewaySessionTools: () => ({}),
      },
      runtimeRoutes: {
        executeCanonicalChatSend,
      },
      gatewayControl: {},
      webSecurity: {
        isAuthorizedUpgrade: () => true,
      },
    } as unknown as ConstructorParameters<typeof WebAppRouteDepsFactoryService>[0]);

    try {
      const deps1 = factory.buildGatewayControlSocketDeps();
      const deps2 = factory.buildGatewayControlSocketDeps();

      expect(deps1.conversationService).toBe(deps2.conversationService);
      expect(deps1.realtimeService).toBe(deps2.realtimeService);
      expect(deps1.threadService).toBe(deps2.threadService);
      expect(deps1.conversationApprovalService).toBe(deps2.conversationApprovalService);

      const authCtx = deps1.getAuthContext!();
      expect(authCtx.userId).toBe('alice');
      expect(authCtx.orgRole).toBe('owner');

      const channel = deps1.conversationService!.createChannel(authCtx, {
        name: 'shared-graph',
        visibility: 'public',
      });
      const receivedEvents: Array<{ type: string; conversationId?: string }> = [];
      const subId = deps2.realtimeService!.connect(authCtx, (evt) => {
        receivedEvents.push({ type: evt.type, conversationId: evt.conversationId });
      });
      deps2.realtimeService!.subscribeChannel(subId, channel.id);

      deps1.threadService!.registerMessage(authCtx, {
        id: 'm-root-shared' as MessageId,
        conversationId: channel.id,
        body: 'cross-connection realtime event',
      });
      expect(receivedEvents).toEqual([
        { type: 'message.created', conversationId: channel.id },
      ]);

      // Default actionExecutor dispatches chat.send via executeCanonicalChatSend without TS2339.
      const apr = deps1.conversationApprovalService!.requestApproval(authCtx, {
        conversationId: channel.id,
        messageId: 'm-root-shared' as MessageId,
        action: 'chat.send',
        actionPayload: { sessionId: 'sess-chat-1', message: 'approved canonical send' },
        requestedBy: 'agent-ops',
        requestedTo: authCtx.userId,
      });
      const decided = await deps2.conversationApprovalService!.decideApproval(authCtx, {
        approvalId: apr.id,
        decision: 'approve',
      });
      expect(decided.executionStatus).toBe('succeeded');
      expect(executeCanonicalChatSend).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'sess-chat-1',
          message: 'approved canonical send',
        }),
        expect.anything(),
      );
    } finally {
      factory.shutdown();
    }
  });
});
