import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Channel,
  ClientId,
  ConversationId,
  ConversationSubmissionKey,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import { SqliteConversationRepository } from '../electron/bridge/conversation/SqliteConversationRepository';
import {
  OutboxRecoveryScheduler,
  OutboxRecoveryService,
} from '../src/core/conversation/OutboxRecoveryService';
import { GatewayOutboxReconciliationAdapter } from '../src/core/conversation/GatewayOutboxReconciliation';
import {
  ConversationService,
  parsePersistedResult,
} from '../src/core/conversation/ConversationService';
import { AuthorizationService } from '../src/core/authorization/AuthorizationService';
import {
  createDirectConversationTarget,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
} from '../src/core/conversation/ConversationStore';
import { IpcConversationPersistence } from '../src/core/conversation/DesktopConversationPersistence';
import { createConversationIpcHandlers } from '../electron/bridge/conversation/ConversationBridge';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}));

const repos: SqliteConversationRepository[] = [];
const dirs: string[] = [];

afterEach(() => {
  for (const r of repos.splice(0)) r.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tempRepo(): SqliteConversationRepository {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-audit-'));
  dirs.push(dir);
  const repo = new SqliteConversationRepository(path.join(dir, 'conv.sqlite'));
  repos.push(repo);
  return repo;
}

describe('Audit Fixes — Outbox lease ownership, indeterminate preservation, and Gateway reconciliation', () => {
  it('never marks an indeterminate submission as failed even after maxAttempts and enforces lease owner on completion', async () => {
    const repo = tempRepo();
    const orgId = 'org-personal' as OrgId;
    const userId = 'user-local' as UserId;
    const clientId = 'client-indet' as ClientId;
    const key: ConversationSubmissionKey = { orgId, userId, clientId };

    const channel: Channel = {
      id: 'chan-1' as ConversationId,
      orgId,
      backend: 'gateway',
      kind: 'dm',
      name: 'DM',
      visibility: 'private',
      audienceRoleIds: [],
      sessionId: 'chan-1' as SessionId,
      memberSessionIds: ['chan-1' as SessionId],
      dmKey: 'u:user-local|a:chan-1',
      createdByUserId: userId,
      createdAt: 1,
      updatedAt: 1,
    };

    repo.beginSubmission({
      key,
      channel,
      message: {
        id: 'm-1' as Channel['id'] & string & never,
        orgId,
        channelId: channel.id,
        clientId,
        author: { type: 'person', id: userId },
        role: 'user',
        body: 'hi',
        createdAt: 1,
        updatedAt: 1,
      },
      fingerprint: 'fp-1',
      createdAt: 1,
      payloadJson: JSON.stringify({ target: { backend: 'gateway', kind: 'direct', id: 'chan-1' }, message: 'hi' }),
    });

    let clock = 1_000;
    const recovery = new OutboxRecoveryService({
      persistence: {
        claimOutboxSubmission: async (c) => repo.claimOutboxSubmission(c),
        completeSubmission: async (c) => repo.completeSubmission(c),
        listRecoverableSubmissions: async (o, n, l) => repo.listRecoverableSubmissions(o, n, l),
        markSubmissionNeedsReconciliation: async (m) => repo.markSubmissionNeedsReconciliation(m),
      },
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'indeterminate', reason: 'host unreachable' }),
        redispatchSubmission: async () => '{"ok":true}',
      },
      workerId: 'worker-a',
      maxAttempts: 2,
      now: () => clock,
      random: () => 0.5,
    });

    for (let i = 0; i < 3; i += 1) {
      clock += 120_000;
      const outcome = await recovery.recoverOne(key);
      expect(outcome).toMatchObject({ key, outcome: 'needs_reconciliation' });
    }

    const claimed = repo.claimOutboxSubmission({
      key,
      workerId: 'worker-a',
      leaseDurationMs: 30_000,
      now: clock + 120_000,
    });
    expect(claimed?.leaseOwner).toBe('worker-a');

    expect(() =>
      repo.completeSubmission({
        key,
        resultJson: '{"ok":true}',
        updatedAt: clock + 121_000,
        workerId: 'worker-b',
      }),
    ).toThrow(/lease is held by another/i);
  });

  it('reconciles via conversation.reconcile RPC and produces a valid versioned ConversationServiceSendResult receipt on redispatch', async () => {
    const reconcileConversationSubmission = vi.fn(async () => ({ status: 'definitely_absent' as const }));
    const sendRoomMessage = vi.fn(async (params: { groupId: string; message: string; clientId?: ClientId }) => ({
      groupId: params.groupId as unknown as import('@zavorth/gateway-client-core').GroupId,
      policy: 'everyone' as const,
      reason: 'ok',
      recipients: [],
      assignments: [{ sessionId: 's1' as SessionId, ok: true }],
      echoedClientId: params.clientId,
    }));
    const sendMessage = vi.fn();

    const adapter = new GatewayOutboxReconciliationAdapter({
      getClient: () => ({ reconcileConversationSubmission, sendRoomMessage, sendMessage }),
    });

    const key: ConversationSubmissionKey = {
      orgId: 'org-personal' as OrgId,
      userId: 'user-local' as UserId,
      clientId: 'client-stable-99' as ClientId,
    };

    const status = await adapter.reconcileSubmission(key);
    expect(status).toEqual({ status: 'definitely_absent' });
    expect(reconcileConversationSubmission).toHaveBeenCalledWith({ clientId: 'client-stable-99' });

    const resultJson = await adapter.redispatchSubmission({
      key,
      fingerprint: 'fp',
      state: 'dispatching',
      attemptCount: 1,
      nextAttemptAt: null,
      leaseOwner: 'w1',
      leaseExpiresAt: 99_999,
      resultJson: null,
      error: null,
      payloadJson: JSON.stringify({
        target: { backend: 'gateway', kind: 'channel', id: 'grp-1', groupId: 'grp-1', memberSessionIds: [] },
        message: 'hello room',
      }),
      createdAt: 1,
      updatedAt: 1,
    });
    const parsed = parsePersistedResult(resultJson);
    expect(parsed.receiptVersion).toBe(1);
    expect(parsed.clientId).toBe('client-stable-99');
    expect(parsed.status).toBe('accepted');
    expect(parsed.mentionDeliveries).toEqual([]);
    expect(parsed.raw).toMatchObject({
      groupId: 'grp-1',
      assignments: [{ sessionId: 's1', ok: true }],
    });
    expect(sendRoomMessage).toHaveBeenCalledWith({
      groupId: 'grp-1',
      message: 'hello room',
      clientId: 'client-stable-99',
    });
  });

  it('replays a found_completed reconciled submission through ConversationService.send() without persistence_corrupt and retries via scheduler at nextAttemptAt', async () => {
    try {
      const repo = tempRepo();
      const handlers = createConversationIpcHandlers(repo);
      const persistence = new IpcConversationPersistence({
        sendIpc: async <TResult = unknown, TPayload = unknown>(channel: string, payload?: TPayload): Promise<TResult> => {
          const handler = handlers.get(channel);
          if (!handler) throw new Error(`Missing handler: ${channel}`);
          return (await handler(payload)) as TResult;
        },
      });

      const target = createDirectConversationTarget({ id: 'sess-reconcile-1', backend: 'gateway' });
      const clientId = 'client-audit-replay-1' as ClientId;
      const makeSvc = (sendDirect: () => Promise<{ ok: boolean; sessionId: string; messageId?: string; status?: string }>) =>
        new ConversationService({
          selection: { get: () => null },
          persistence,
          delivery: {
            sendDirect,
            sendRoom: async () => {
              throw new Error('unexpected room send');
            },
            deliverMention: async () => {},
          },
          authorization: new AuthorizationService({
            actor: { userId: LOCAL_USER_ID, orgId: PERSONAL_ORG_ID, role: 'owner' },
            resolveConversation: () => ({
              orgId: PERSONAL_ORG_ID,
              kind: 'direct',
              participantIds: [LOCAL_USER_ID],
            }),
          }),
        });

      vi.useFakeTimers();
      vi.setSystemTime(10_000);
      await expect(
        makeSvc(async () => {
          throw new Error('socket dropped mid-flight');
        }).send({ target, message: 'hello durable replay', clientId }),
      ).rejects.toThrow('socket dropped mid-flight');

      let reconcileCalls = 0;
      const recovery = new OutboxRecoveryService({
        persistence,
        reconciliation: new GatewayOutboxReconciliationAdapter({
          getClient: () => ({
            reconcileConversationSubmission: async () => {
              reconcileCalls += 1;
              if (reconcileCalls === 1) {
                return { status: 'indeterminate', reason: 'host restarting' };
              }
              return {
                status: 'found_completed',
                result: {
                  ok: true,
                  sessionId: 'sess-reconcile-1',
                  messageId: 'msg-reconciled-99',
                  status: 'accepted',
                },
              };
            },
            sendMessage: vi.fn(),
            sendRoomMessage: vi.fn(),
          }),
        }),
        workerId: 'audit-scheduler-worker',
        baseBackoffMs: 2_000,
        maxBackoffMs: 10_000,
        jitterRatio: 0,
        now: () => Date.now(),
        random: () => 0.5,
      });

      const scheduler = new OutboxRecoveryScheduler({
        orgId: PERSONAL_ORG_ID,
        recovery,
        minRescheduleDelayMs: 500,
      });

      scheduler.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(reconcileCalls).toBe(1);

      // Deferred with attemptCount=2 -> nextAttemptAt = now + 4000ms.
      await vi.advanceTimersByTimeAsync(3_999);
      expect(reconcileCalls).toBe(1);

      await vi.advanceTimersByTimeAsync(1);
      expect(reconcileCalls).toBe(2);
      scheduler.stop();

      const replaySendDirect = vi.fn();
      const replayed = await makeSvc(replaySendDirect).send({
        target,
        message: 'hello durable replay',
        clientId,
      });
      expect(replaySendDirect).not.toHaveBeenCalled();
      expect(replayed.receiptVersion).toBe(1);
      expect(replayed.clientId).toBe(clientId);
      expect(replayed.messageId).toBe('msg-reconciled-99');
    } finally {
      vi.useRealTimers();
    }
  });
});
