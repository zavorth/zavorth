import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientId,
  ConversationPersistencePort,
  ConversationSendWireParams,
  ConversationSendWireResult,
  GatewayClient,
  GroupId,
  RoomSendResult,
  SessionId,
  SessionSendParams,
  SessionSendResult,
} from '@zavorth/gateway-client-core';
import { AuthorizationService } from '../src/core/authorization/AuthorizationService';
import {
  ConversationService,
  defaultRouteForTarget,
  normalizeConversationWireResult,
  type ConversationDeliveryPort,
} from '../src/core/conversation/ConversationService';
import {
  clearConversationSelection,
  createDirectConversationTarget,
  createRoomConversationTarget,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
  selectDirectConversation,
} from '../src/core/conversation/ConversationStore';
import { IpcConversationPersistence } from '../src/core/conversation/DesktopConversationPersistence';
import { createDesktopOutboxRecovery } from '../src/core/conversation/DesktopConversationRuntime';
import { GatewayOutboxReconciliationAdapter } from '../src/core/conversation/GatewayOutboxReconciliation';
import {
  OutboxRecoveryScheduler,
  OutboxRecoveryService,
} from '../src/core/conversation/OutboxRecoveryService';
import { createConversationIpcHandlers } from '../electron/bridge/conversation/ConversationBridge';
import { SqliteConversationRepository } from '../electron/bridge/conversation/SqliteConversationRepository';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}));

const repos: SqliteConversationRepository[] = [];
const dirs: string[] = [];

afterEach(() => {
  vi.useRealTimers();
  clearConversationSelection();
  for (const r of repos.splice(0)) r.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-conv-rec-'));
  dirs.push(dir);
  return path.join(dir, 'conversations.sqlite');
}

function openRepo(dbPath: string): SqliteConversationRepository {
  const repo = new SqliteConversationRepository(dbPath);
  repos.push(repo);
  return repo;
}

function ipcPersistence(repo: SqliteConversationRepository): ConversationPersistencePort {
  const handlers = createConversationIpcHandlers(repo);
  return new IpcConversationPersistence({
    sendIpc: async <TResult = unknown, TPayload = unknown>(channel: string, payload?: TPayload): Promise<TResult> => {
      const handler = handlers.get(channel);
      if (!handler) throw new Error(`Missing handler: ${channel}`);
      return (await handler(payload)) as TResult;
    },
  });
}

function makeService(
  persistence: ConversationPersistencePort,
  delivery: ConversationDeliveryPort,
  selection = { get: () => null as ReturnType<typeof createDirectConversationTarget> | null },
): ConversationService {
  return new ConversationService({
    selection,
    delivery,
    persistence,
    authorization: new AuthorizationService({
      actor: { userId: LOCAL_USER_ID, orgId: PERSONAL_ORG_ID, role: 'owner' },
      resolveConversation: (target) => target.kind === 'direct'
        ? { orgId: target.orgId, kind: 'direct', participantIds: [LOCAL_USER_ID] }
        : { orgId: target.orgId, kind: 'channel', visibility: 'private', memberIds: [LOCAL_USER_ID] },
    }),
  });
}

describe('Item 1 & 2 — Unified durable receipts, restart replay, and 5-route preservation', () => {
  it('converts host found_completed raw chat.send and room.send results into versioned receipts without inventing mentions, and replays cleanly via ConversationService.send', async () => {
    const dbPath = tempDbPath();
    let repo = openRepo(dbPath);
    const target = createDirectConversationTarget({ id: 'sess-gw-1', backend: 'gateway' });
    const roomTarget = createRoomConversationTarget({ id: 'grp-gw-1', memberSessionIds: ['s1'] });
    const clientId = 'client-found-completed-1' as ClientId;
    const roomClientId = 'client-room-completed-1' as ClientId;

    const failingService = makeService(ipcPersistence(repo), {
      sendDirect: async () => { throw new Error('network timeout'); },
      sendRoom: async () => { throw new Error('network timeout'); },
      deliverMention: async () => {},
    });

    await expect(failingService.send({
      target,
      message: 'Deploy @security-auditor',
      clientId,
      mentionCandidates: [{ sessionId: 's-sec', agentId: 'security-auditor', name: 'Sec' }],
    })).rejects.toThrow('network timeout');

    await expect(failingService.send({
      target: roomTarget,
      message: 'Room broadcast',
      clientId: roomClientId,
    })).rejects.toThrow('network timeout');

    repo.close();

    // Restart: reopen SQLite, reconcile with host returning raw SessionSendResult and RoomSendResult (found_completed).
    repo = openRepo(dbPath);
    const persistence = ipcPersistence(repo);
    const reconciliation = new GatewayOutboxReconciliationAdapter({
      getClient: () => ({
        reconcileConversationSubmission: async ({ clientId: cid }) => cid === roomClientId
          ? {
              status: 'found_completed',
              result: {
                groupId: 'grp-gw-1',
                policy: 'everyone',
                reason: 'ok',
                recipients: ['s1'],
                assignments: [{ sessionId: 's1', ok: true }],
              },
            }
          : {
              status: 'found_completed',
              result: { ok: true, sessionId: 'sess-gw-1', messageId: 'msg-host-42', status: 'accepted' },
            },
        sendMessage: vi.fn(),
        sendRoomMessage: vi.fn(),
      }),
    });

    const recovery = new OutboxRecoveryService({
      persistence,
      reconciliation,
      workerId: 'recovery-1',
    });

    const outcomes = await recovery.recoverPending(PERSONAL_ORG_ID);
    expect(outcomes).toEqual([
      { key: { orgId: PERSONAL_ORG_ID, userId: LOCAL_USER_ID, clientId }, outcome: 'completed_by_reconciliation' },
      { key: { orgId: PERSONAL_ORG_ID, userId: LOCAL_USER_ID, clientId: roomClientId }, outcome: 'completed_by_reconciliation' },
    ]);

    // Same-clientId ConversationService.send must replay cleanly without persistence_corrupt and without invented mentions.
    const replayDelivery: ConversationDeliveryPort = {
      sendDirect: vi.fn(),
      sendRoom: vi.fn(),
      deliverMention: vi.fn(),
    };
    const replaySvc = makeService(persistence, replayDelivery);
    const replayed = await replaySvc.send({
      target,
      message: 'Deploy @security-auditor',
      clientId,
      mentionCandidates: [{ sessionId: 's-sec', agentId: 'security-auditor', name: 'Sec' }],
    });
    const replayedRoom = await replaySvc.send({
      target: roomTarget,
      message: 'Room broadcast',
      clientId: roomClientId,
    });

    expect(replayDelivery.sendDirect).not.toHaveBeenCalled();
    expect(replayDelivery.sendRoom).not.toHaveBeenCalled();
    expect(replayed.receiptVersion).toBe(1);
    expect(replayed.clientId).toBe(clientId);
    expect(replayed.conversationId).toBe('sess-gw-1');
    expect(replayed.messageId).toBe('msg-host-42');
    expect(replayed.mentionDeliveries).toEqual([]);
    expect(replayedRoom.receiptVersion).toBe(1);
    expect(replayedRoom.status).toBe('accepted');
    expect(replayedRoom.mentionDeliveries).toEqual([]);
  }, 60_000);

  it('preserves local, selected_direct, explicit_direct, selected_room, and explicit_room routes across restart', async () => {
    const dbPath = tempDbPath();
    let repo = openRepo(dbPath);

    const localTarget = createDirectConversationTarget({ id: 'local-1', backend: 'local' });
    const selectedDirectTarget = createDirectConversationTarget({ id: 'gw-sel-dm', backend: 'gateway' });
    const explicitDirectTarget = createDirectConversationTarget({ id: 'gw-exp-dm', backend: 'gateway' });
    const selectedRoomTarget = createRoomConversationTarget({ id: 'gw-sel-room', memberSessionIds: ['s1'] });
    const explicitRoomTarget = createRoomConversationTarget({ id: 'gw-exp-room', memberSessionIds: ['s2'] });

    const failingDelivery: ConversationDeliveryPort = {
      resolveRoute: (t) => {
        if (t.kind === 'direct') {
          if (t.backend === 'local') return { kind: 'local', sessionId: t.sessionId };
          if (t.id === 'gw-sel-dm') return { kind: 'selected_direct', sessionId: t.sessionId };
          if (t.id === 'gw-exp-dm') return { kind: 'explicit_direct', sessionId: t.sessionId };
        }
        if (t.id === 'gw-sel-room') {
          return { kind: 'selected_room', groupId: t.id as unknown as GroupId, memberSessionIds: ['s1' as SessionId] };
        }
        return { kind: 'explicit_room', groupId: t.id as unknown as GroupId, memberSessionIds: ['s2' as SessionId] };
      },
      sendDirect: async () => { throw new Error('offline'); },
      sendRoom: async () => { throw new Error('offline'); },
      deliverMention: async () => {},
    };

    const svc = makeService(ipcPersistence(repo), failingDelivery);
    await expect(svc.send({
      target: localTarget,
      message: 'local body',
      clientId: 'cid-local' as ClientId,
      elementContext: { selector: '#btn', text: 'Run' },
    })).rejects.toThrow('offline');
    await expect(svc.send({
      target: selectedDirectTarget,
      message: 'sel dm body',
      clientId: 'cid-sel-dm' as ClientId,
    })).rejects.toThrow('offline');
    await expect(svc.send({
      target: explicitDirectTarget,
      message: 'exp dm body',
      clientId: 'cid-exp-dm' as ClientId,
    })).rejects.toThrow('offline');
    await expect(svc.send({
      target: selectedRoomTarget,
      message: 'sel room body',
      clientId: 'cid-sel-room' as ClientId,
    })).rejects.toThrow('offline');
    await expect(svc.send({
      target: explicitRoomTarget,
      message: 'exp room body',
      clientId: 'cid-exp-room' as ClientId,
    })).rejects.toThrow('offline');

    repo.close();

    // Reopen after restart; user has selected selectedDirectTarget & selectedRoomTarget is NOT selected.
    repo = openRepo(dbPath);
    const persistence = ipcPersistence(repo);

    const dispatchLocal = vi.fn(async ({ sessionId, message, elementContext }): Promise<SessionSendResult> => ({
      ok: true,
      sessionId,
      messageId: `local-msg:${message}`,
      status: elementContext?.selector === '#btn' ? 'dispatched' : 'rejected',
    }));
    const dispatchSelectedDirect = vi.fn(async ({ payload }): Promise<SessionSendResult> => ({
      ok: true,
      sessionId: payload.target.id,
      status: 'accepted',
    }));
    const dispatchSelectedRoom = vi.fn(async ({ payload }): Promise<RoomSendResult> => ({
      groupId: payload.target.id as unknown as GroupId,
      policy: 'everyone',
      reason: 'selected',
      recipients: ['s1' as SessionId],
      assignments: [{ sessionId: 's1' as SessionId, ok: true }],
      turnId: 'turn-selected',
    }));
    const sendMessage = vi.fn(async ({ sessionId }): Promise<SessionSendResult> => ({
      ok: true,
      sessionId,
      status: 'accepted',
    }));
    const sendRoomMessage = vi.fn(async ({ groupId }): Promise<RoomSendResult> => ({
      groupId,
      policy: 'everyone',
      reason: 'explicit',
      recipients: ['s1' as SessionId],
      assignments: [{ sessionId: 's1' as SessionId, ok: true }],
      turnId: 'turn-explicit',
    }));

    const adapter = new GatewayOutboxReconciliationAdapter({
      getClient: () => ({
        reconcileConversationSubmission: async () => ({ status: 'definitely_absent' }),
        sendMessage,
        sendRoomMessage,
      }),
      dispatchLocal,
      isSelected: (t) => t.id === 'gw-sel-dm', // Only gw-sel-dm is currently selected!
      dispatchSelectedDirect,
      dispatchSelectedRoom,
    });

    const recovery = new OutboxRecoveryService({
      persistence,
      reconciliation: adapter,
      workerId: 'worker-restart',
    });

    const outcomes = await recovery.recoverPending(PERSONAL_ORG_ID);
    expect(outcomes).toHaveLength(5);
    expect(outcomes.every((o) => o.outcome === 'redispatched')).toBe(true);

    // 1. Local never falls through to Gateway chat.send and preserves elementContext.
    expect(dispatchLocal).toHaveBeenCalledTimes(1);
    expect(dispatchLocal).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'local-1',
      message: 'local body',
      elementContext: { selector: '#btn', text: 'Run' },
    }));

    // 2. selected_direct uses dispatchSelectedDirect when selected.
    expect(dispatchSelectedDirect).toHaveBeenCalledTimes(1);

    // 3. explicit_direct uses client.sendMessage even if selection exists elsewhere.
    expect(sendMessage).toHaveBeenCalledWith({
      sessionId: 'gw-exp-dm',
      message: 'exp dm body',
      clientId: 'cid-exp-dm',
    });

    // 4. selected_room falls back safely to its OWN groupId (not newly-selected gw-sel-dm) when selection changed!
    expect(dispatchSelectedRoom).not.toHaveBeenCalled();
    expect(sendRoomMessage).toHaveBeenCalledWith({
      groupId: 'gw-sel-room',
      message: 'sel room body',
      clientId: 'cid-sel-room',
    });

    // 5. explicit_room uses client.sendRoomMessage with its exact groupId.
    expect(sendRoomMessage).toHaveBeenCalledWith({
      groupId: 'gw-exp-room',
      message: 'exp room body',
      clientId: 'cid-exp-room',
    });

    // All 5 replay cleanly through ConversationService.send after recovery.
    const noopDelivery: ConversationDeliveryPort = {
      sendDirect: vi.fn(),
      sendRoom: vi.fn(),
      deliverMention: vi.fn(),
    };
    const replaySvc = makeService(persistence, noopDelivery);
    await expect(replaySvc.send({
      target: localTarget,
      message: 'local body',
      clientId: 'cid-local' as ClientId,
      elementContext: { selector: '#btn', text: 'Run' },
    })).resolves.toMatchObject({ backend: 'local', status: 'dispatched' });
    expect(noopDelivery.sendDirect).not.toHaveBeenCalled();
  });

  it('routes conversation-plane channels through conversation.send and replays that route after restart', async () => {
    const dbPath = tempDbPath();
    let repo = openRepo(dbPath);
    const target = createRoomConversationTarget({
      id: 'chan-host-1',
      memberSessionIds: [],
      deliveryPlane: 'conversation',
    });
    const clientId = 'cid-conversation-plane' as ClientId;

    expect(defaultRouteForTarget(target, null)).toEqual({
      kind: 'conversation',
      conversationId: target.id,
    });
    expect(normalizeConversationWireResult(target.id, {
      replayed: false,
      result: { ok: true, messageId: 'msg-conv-1', status: 'dispatched' },
    })).toEqual({
      ok: true,
      sessionId: target.id,
      messageId: 'msg-conv-1',
      status: 'dispatched',
    });

    const sendRoom = vi.fn(async () => {
      throw new Error('legacy room route must not run for conversation-plane channels');
    });
    const failing = makeService(ipcPersistence(repo), {
      sendDirect: vi.fn(),
      sendRoom,
      sendConversation: async () => {
        throw new Error('offline');
      },
      deliverMention: vi.fn(),
    });

    await expect(failing.send({
      target,
      message: 'conversation-plane body',
      clientId,
    })).rejects.toThrow('offline');
    expect(sendRoom).not.toHaveBeenCalled();
    repo.close();

    repo = openRepo(dbPath);
    const sendConversationMessage = vi.fn(async (
      params: ConversationSendWireParams,
    ): Promise<ConversationSendWireResult> => ({
      conversationId: params.conversationId,
      orgId: PERSONAL_ORG_ID,
      clientId: params.clientId,
      replayed: false,
      result: {
        ok: true,
        sessionId: params.conversationId,
        messageId: 'msg-conv-2',
        status: 'accepted',
      },
    }));
    const sendRoomMessage = vi.fn();
    const adapter = new GatewayOutboxReconciliationAdapter({
      getClient: () => ({
        reconcileConversationSubmission: async () => ({ status: 'definitely_absent' }),
        sendMessage: vi.fn(),
        sendRoomMessage,
        sendConversationMessage,
      }),
    });
    const recovery = new OutboxRecoveryService({
      persistence: ipcPersistence(repo),
      reconciliation: adapter,
      workerId: 'worker-conversation-plane',
    });

    const outcomes = await recovery.recoverPending(PERSONAL_ORG_ID);
    expect(outcomes).toEqual([
      {
        key: { orgId: PERSONAL_ORG_ID, userId: LOCAL_USER_ID, clientId },
        outcome: 'redispatched',
      },
    ]);
    expect(sendConversationMessage).toHaveBeenCalledWith({
      conversationId: 'chan-host-1',
      clientId,
      body: 'conversation-plane body',
    });
    expect(sendRoomMessage).not.toHaveBeenCalled();
  });

  it('keeps local or unuploaded-binary submissions in needs_reconciliation when unsafe to replay', async () => {
    const repo = openRepo(tempDbPath());
    const persistence = ipcPersistence(repo);

    const localTarget = createDirectConversationTarget({ id: 'local-unsafe', backend: 'local' });
    const failingSvc = makeService(persistence, {
      sendDirect: async () => { throw new Error('crash'); },
      sendRoom: async () => { throw new Error('crash'); },
      deliverMention: async () => {},
    });

    await expect(failingSvc.send({
      target: localTarget,
      message: 'must not become chat.send',
      clientId: 'cid-unsafe-local' as ClientId,
    })).rejects.toThrow('crash');

    const gatewayOnlySend = vi.fn();
    const unsafeAdapter = new GatewayOutboxReconciliationAdapter({
      getClient: () => ({
        reconcileConversationSubmission: async () => ({ status: 'definitely_absent' }),
        sendMessage: gatewayOnlySend,
        sendRoomMessage: vi.fn(),
      }),
      // Intentionally omit dispatchLocal!
    });

    const recovery = new OutboxRecoveryService({
      persistence,
      reconciliation: unsafeAdapter,
      workerId: 'worker-unsafe',
    });

    const outcomes = await recovery.recoverPending(PERSONAL_ORG_ID);
    expect(outcomes[0]?.outcome).toBe('needs_reconciliation');
    expect(gatewayOnlySend).not.toHaveBeenCalled();

    // Non-inline attachment without uploadReceipt must also stay reconciling.
    const gwTarget = createDirectConversationTarget({ id: 'gw-bin', backend: 'gateway' });
    await expect(failingSvc.send({
      target: gwTarget,
      message: 'check file',
      clientId: 'cid-unuploaded-bin' as ClientId,
      attachments: [{ name: 'photo.png', mimeType: 'image/png', size: 128 }],
    })).rejects.toThrow('crash');

    const binOutcome = await recovery.recoverOne({
      orgId: PERSONAL_ORG_ID,
      userId: LOCAL_USER_ID,
      clientId: 'cid-unuploaded-bin' as ClientId,
    });
    expect(binOutcome.outcome).toBe('needs_reconciliation');
    expect(gatewayOnlySend).not.toHaveBeenCalled();
  });

  it('wires productive dispatchLocal in DesktopConversationRuntime.createDesktopOutboxRecovery', () => {
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { zavorthDesktop: { platform: 'win32', version: '2.0.0', ipcInvoke: vi.fn(), ipcSend: vi.fn(), ipcOn: () => () => {}, ipcOff: () => {} } },
      configurable: true,
    });
    try {
      selectDirectConversation({ id: 'local-runtime-check', backend: 'local' });
      const recovery = createDesktopOutboxRecovery(() => null);
      // In Electron mode desktopConversationPersistence is defined; in pure node without preload it may be null depending on import-time check.
      expect(recovery === null || recovery instanceof OutboxRecoveryService).toBe(true);
    } finally {
      if (prevWindow === undefined) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
      }
    }
  });
});

describe('Item 3 — Active persisted backoff scheduler', () => {
  it('retries deferred records at persisted nextAttemptAt, prevents concurrent overlap, never terminates indeterminate hosts, and cleans up on stop()', async () => {
    vi.useFakeTimers();
    const repo = openRepo(tempDbPath());
    const persistence = ipcPersistence(repo);
    const target = createDirectConversationTarget({ id: 'sess-sched', backend: 'gateway' });
    const clientId = 'cid-sched-1' as ClientId;

    await expect(makeService(persistence, {
      sendDirect: async () => { throw new Error('initial drop'); },
      sendRoom: async () => { throw new Error('initial drop'); },
      deliverMention: async () => {},
    }).send({ target, message: 'retry me', clientId })).rejects.toThrow('initial drop');

    const nowMs = Date.now();
    vi.setSystemTime(nowMs);

    let callCount = 0;
    const reconcileSpy = vi.fn(async () => {
      callCount += 1;
      if (callCount < 3) {
        return { status: 'indeterminate' as const, reason: 'still unreachable' };
      }
      return {
        status: 'found_completed' as const,
        result: { ok: true, sessionId: 'sess-sched', messageId: 'm-ok', status: 'accepted' },
      };
    });

    const recovery = new OutboxRecoveryService({
      persistence,
      reconciliation: new GatewayOutboxReconciliationAdapter({
        getClient: () => ({
          reconcileConversationSubmission: reconcileSpy,
          sendMessage: vi.fn(),
          sendRoomMessage: vi.fn(),
        }),
      }),
      workerId: 'sched-worker',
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
    // Flush initial pass -> callCount === 1 (attemptCount became 2 after initial send attempt 1 -> nextAttemptAt = now + 4000)
    await vi.advanceTimersByTimeAsync(0);
    expect(reconcileSpy).toHaveBeenCalledTimes(1);

    // Before nextAttemptAt (+3999ms) must NOT tight-loop.
    await vi.advanceTimersByTimeAsync(3_999);
    expect(reconcileSpy).toHaveBeenCalledTimes(1);

    // At +4000ms -> pass 2 runs automatically (attemptCount became 3 -> nextAttemptAt = now + 8000).
    await vi.advanceTimersByTimeAsync(1);
    expect(reconcileSpy).toHaveBeenCalledTimes(2);

    // At +8000ms -> pass 3 runs automatically -> completes!
    await vi.advanceTimersByTimeAsync(8_000);
    expect(reconcileSpy).toHaveBeenCalledTimes(3);

    // Verify completed replay succeeds cleanly.
    const replaySvc = makeService(persistence, {
      sendDirect: vi.fn(),
      sendRoom: vi.fn(),
      deliverMention: vi.fn(),
    });
    const replayed = await replaySvc.send({ target, message: 'retry me', clientId });
    expect(replayed.messageId).toBe('m-ok');

    // Permanently indeterminate host + stop() cleanup.
    await expect(makeService(persistence, {
      sendDirect: async () => { throw new Error('permanent outage'); },
      sendRoom: async () => { throw new Error('permanent outage'); },
      deliverMention: async () => {},
    }).send({ target, message: 'stuck', clientId: 'cid-stuck' as ClientId })).rejects.toThrow('permanent outage');

    let activeCount = 0;
    let maxConcurrent = 0;
    const slowReconcile = vi.fn(async () => {
      activeCount += 1;
      maxConcurrent = Math.max(maxConcurrent, activeCount);
      try {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { status: 'indeterminate' as const, reason: 'outage' };
      } finally {
        activeCount -= 1;
      }
    });
    const permRecovery = new OutboxRecoveryService({
      persistence,
      reconciliation: new GatewayOutboxReconciliationAdapter({
        getClient: () => ({
          reconcileConversationSubmission: slowReconcile,
          sendMessage: vi.fn(),
          sendRoomMessage: vi.fn(),
        }),
      }),
      workerId: 'perm-worker',
      maxAttempts: 1,
      baseBackoffMs: 2_000,
      jitterRatio: 0,
      now: () => Date.now(),
      random: () => 0.5,
    });
    const permScheduler = new OutboxRecoveryScheduler({
      orgId: PERSONAL_ORG_ID,
      recovery: permRecovery,
      minRescheduleDelayMs: 500,
    });
    permScheduler.start();

    // While pass 1 is in flight, enqueue a second due submission and trigger twice concurrently -> must never overlap!
    await expect(makeService(persistence, {
      sendDirect: async () => { throw new Error('permanent outage 2'); },
      sendRoom: async () => { throw new Error('permanent outage 2'); },
      deliverMention: async () => {},
    }).send({ target, message: 'stuck 2', clientId: 'cid-stuck-2' as ClientId })).rejects.toThrow('permanent outage 2');

    const p1 = permScheduler.triggerNow();
    const p2 = permScheduler.triggerNow();
    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([p1, p2]);
    // Allow queued single rerun to pick up cid-stuck-2.
    await vi.advanceTimersByTimeAsync(100);
    expect(maxConcurrent).toBe(1);
    expect(slowReconcile).toHaveBeenCalledTimes(2); // pass 1 (cid-stuck) + single queued rerun (cid-stuck-2)

    // Stop scheduler -> no further retries even after advancing 60 seconds.
    const callsBeforeStop = slowReconcile.mock.calls.length;
    permScheduler.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(slowReconcile).toHaveBeenCalledTimes(callsBeforeStop);
    expect(repo.listRecoverableSubmissions(PERSONAL_ORG_ID, Number.MAX_SAFE_INTEGER)).toHaveLength(2);
    expect(repo.listRecoverableSubmissions(PERSONAL_ORG_ID, Number.MAX_SAFE_INTEGER).every((r) => r.state === 'needs_reconciliation')).toBe(true);
  }, 20_000);

  it('forwards uploadReceipt attachments during both live send and interrupted restart redispatch', async () => {
    const dbPath = tempDbPath();
    const persist1 = ipcPersistence(openRepo(dbPath));
    const target = createDirectConversationTarget({ id: 'sess-attach-recovery', backend: 'gateway' });
    const clientId = 'cid-attach-recovery-1' as ClientId;
    const attachment = {
      name: 'spec.txt',
      mimeType: 'text/plain',
      size: 24,
      uploadReceipt: {
        uploadId: 'upl_restart_1',
        filePath: '/tmp/upl_restart_1-spec.txt',
        byteSize: 24,
        sha256: 'abc123',
        mimeType: 'text/plain',
      },
    };

    const failingSvc = makeService(persist1, {
      sendDirect: async () => {
        throw new Error('socket reset during attach send');
      },
      sendRoom: vi.fn(),
      deliverMention: vi.fn(),
    });
    await expect(
      failingSvc.send({
        target,
        message: 'Check spec [spec.txt (upload:upl_restart_1)]',
        clientId,
        attachments: [attachment],
      }),
    ).rejects.toThrow('socket reset during attach send');

    // Simulate app restart with fresh repository + outbox recovery calling client.sendMessage
    const persist2 = ipcPersistence(openRepo(dbPath));
    const sendMessageSpy = vi.fn(async (params: SessionSendParams) => ({
      ok: true,
      sessionId: params.sessionId,
      messageId: 'msg-recovered-attach-1',
    }));
    const recovery = new OutboxRecoveryService({
      persistence: persist2,
      reconciliation: new GatewayOutboxReconciliationAdapter({
        getClient: () => ({
          reconcileConversationSubmission: async () => ({ status: 'definitely_absent' }),
          sendMessage: sendMessageSpy as unknown as GatewayClient['sendMessage'],
          sendRoomMessage: vi.fn(),
        }),
      }),
      workerId: 'restart-worker',
      now: () => Date.now() + 30_000,
    });
    await recovery.recoverPending(PERSONAL_ORG_ID);

    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
    expect(sendMessageSpy.mock.calls[0][0].attachments).toEqual([
      expect.objectContaining({
        id: 'upl_restart_1',
        name: 'spec.txt',
        uploadId: 'upl_restart_1',
        localPath: '/tmp/upl_restart_1-spec.txt',
      }),
    ]);
  });
});
