import { describe, expect, it, vi } from 'vitest';
import type { ConversationId, MessageId, OrgId, UserId } from '@zavorth/gateway-client-core';
import {
  RealtimeClient,
  threadUnreadKey,
  type RealtimeTransportEvent,
  type RealtimeTransportPort,
} from '../src/core/realtime/RealtimeClient';
import { BrowserWebSocketRealtimeTransport } from '../src/core/conversation/DesktopConversationRuntime';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';

describe('Phase 3 — Desktop RealtimeClient reconciliation and deduplication', () => {
  it('reconciles local cache, ignores stale out-of-order events, deduplicates replays, and triggers outbox recovery on reconnect', async () => {
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const sent: Array<Record<string, unknown>> = [];
    const transport: RealtimeTransportPort = {
      connect: (h) => {
        handlers = h;
      },
      disconnect: vi.fn(),
      send: (frame) => {
        sent.push(frame);
      },
    };
    const upsertPresence = vi.fn(async () => {});
    const upsertChannelReads = vi.fn(async () => {});
    const upsertThreadReads = vi.fn(async () => {});
    const recoverPending = vi.fn(async () => []);

    const orgId = 'org-team' as OrgId;
    const userId = 'user-1' as UserId;
    const chanId = 'chan-1' as ConversationId;

    const client = new RealtimeClient({
      orgId,
      userId,
      transport,
      persistence: {
        upsertPresence,
        upsertChannelReads,
        upsertThreadReads,
      },
      outboxRecovery: { recoverPending },
    });

    client.connect();
    handlers.onOpen();

    expect(sent).toContainEqual({ type: 'resume', sinceSeq: 0 });
    expect(recoverPending).toHaveBeenCalledWith(orgId);

    // Newer presence event at t=200.
    const newerPresence: RealtimeTransportEvent = {
      id: 'evt-1',
      seq: 1,
      orgId,
      type: 'presence.changed',
      payload: { subjectType: 'person', subjectId: 'user-2', status: 'online', lastSeenAt: 200 },
      createdAt: 200,
    };
    // Stale late presence event at t=100 must NOT overwrite t=200.
    const stalePresence: RealtimeTransportEvent = {
      id: 'evt-2',
      seq: 2,
      orgId,
      type: 'presence.changed',
      payload: { subjectType: 'person', subjectId: 'user-2', status: 'offline', lastSeenAt: 100 },
      createdAt: 100,
    };

    await client.applyEvent(newerPresence);
    await client.applyEvent(newerPresence); // duplicate ignored
    await client.applyEvent(stalePresence);

    expect(client.state.presenceBySubject.get('person:user-2')?.status).toBe('online');
    expect(upsertPresence).toHaveBeenCalledTimes(1);

    // Message created increments unread; read resets to 0 and reconciles persistence.
    await client.applyEvent({
      id: 'evt-3',
      seq: 3,
      orgId,
      conversationId: chanId,
      type: 'message.created',
      payload: { authorType: 'person', authorId: 'user-2' },
      createdAt: 250,
    });
    expect(client.state.unreadByConversation.get(chanId)).toBe(1);

    await client.applyEvent({
      id: 'evt-4',
      seq: 4,
      orgId,
      conversationId: chanId,
      type: 'message.read',
      payload: { userId, lastReadMessageId: 'm-1' as MessageId, lastReadAt: 250, muted: false },
      createdAt: 260,
    });
    expect(client.state.unreadByConversation.get(chanId)).toBe(0);
    expect(upsertChannelReads).toHaveBeenCalledTimes(1);

    // Thread reply increments unreadByThread (without polluting channel unread), and thread.read clears + persists it.
    const threadRootId = 'm-1' as MessageId;
    await client.applyEvent({
      id: 'evt-5',
      seq: 5,
      orgId,
      conversationId: chanId,
      type: 'message.created',
      payload: { authorType: 'person', authorId: 'user-2', threadId: threadRootId },
      createdAt: 270,
    });
    expect(client.state.unreadByConversation.get(chanId)).toBe(0);
    expect(client.state.unreadByThread.get(threadUnreadKey(chanId, threadRootId))).toBe(1);

    await client.applyEvent({
      id: 'evt-6',
      seq: 6,
      orgId,
      conversationId: chanId,
      type: 'thread.read',
      payload: {
        threadId: threadRootId,
        userId,
        lastReadMessageId: 'm-2' as MessageId,
        lastReadAt: 270,
        following: true,
      },
      createdAt: 280,
    });
    expect(client.state.unreadByThread.get(threadUnreadKey(chanId, threadRootId))).toBe(0);
    expect(upsertThreadReads).toHaveBeenCalledTimes(1);

    // Mention notifications are recorded only for the authenticated user.
    await client.applyEvent({
      id: 'evt-7',
      seq: 7,
      orgId,
      conversationId: chanId,
      type: 'mention.created',
      payload: { notificationId: 'notif-other', userId: 'user-2', messageId: 'm-2', threadId: threadRootId, authorId: 'user-2' },
      createdAt: 285,
    });
    await client.applyEvent({
      id: 'evt-8',
      seq: 8,
      orgId,
      conversationId: chanId,
      type: 'mention.created',
      payload: { notificationId: 'notif-1', userId, messageId: 'm-2', threadId: threadRootId, authorId: 'user-2' },
      createdAt: 290,
    });
    expect(client.state.mentionNotifications).toHaveLength(1);
    expect(client.state.mentionNotifications[0]?.id).toBe('notif-1');
  });

  it('adopts authenticated orgId/userId on ready, filters own messages, and tracks realtime approval events', async () => {
    let handlers!: Parameters<RealtimeTransportPort['connect']>[0];
    const sent: Array<Record<string, unknown>> = [];
    const transport: RealtimeTransportPort = {
      connect: (h) => {
        handlers = h;
      },
      disconnect: vi.fn(),
      send: (frame) => {
        sent.push(frame);
      },
    };

    const client = new RealtimeClient({
      orgId: 'org-personal' as OrgId,
      userId: 'user-local' as UserId,
      transport,
    });

    const chanId = 'chan-acme' as ConversationId;
    client.connect();
    client.subscribeChannel(chanId);
    handlers.onOpen();
    handlers.onReady?.({ orgId: 'org-acme' as OrgId, userId: 'alice' as UserId });

    expect(client.state.orgId).toBe('org-acme');
    expect(client.state.userId).toBe('alice');

    // Remote presence for authenticated org-acme is accepted.
    await client.applyEvent({
      id: 'evt-acme-1',
      seq: 1,
      orgId: 'org-acme' as OrgId,
      type: 'presence.changed',
      payload: { subjectType: 'person', subjectId: 'bob', status: 'online', lastSeenAt: 300 },
      createdAt: 300,
    });
    expect(client.state.presenceBySubject.size).toBe(1);
    expect(client.state.presenceBySubject.get('person:bob')?.status).toBe('online');

    // Alice's own message is NOT counted as unread.
    await client.applyEvent({
      id: 'evt-acme-2',
      seq: 2,
      orgId: 'org-acme' as OrgId,
      conversationId: chanId,
      type: 'message.created',
      payload: { authorType: 'person', authorId: 'alice' },
      createdAt: 310,
    });
    expect(client.state.unreadByConversation.get(chanId) ?? 0).toBe(0);

    // Bob's message IS counted as unread.
    await client.applyEvent({
      id: 'evt-acme-3',
      seq: 3,
      orgId: 'org-acme' as OrgId,
      conversationId: chanId,
      type: 'message.created',
      payload: { authorType: 'person', authorId: 'bob' },
      createdAt: 320,
    });
    expect(client.state.unreadByConversation.get(chanId)).toBe(1);

    // Realtime approval.requested and approval.decided update approvalEventsByConversation.
    await client.applyEvent({
      id: 'evt-acme-4',
      seq: 4,
      orgId: 'org-acme' as OrgId,
      conversationId: chanId,
      type: 'approval.requested',
      payload: {
        approvalId: 'apr-1',
        messageId: 'm-1',
        action: 'shell.exec',
        requestedBy: 'agent-1',
        requestedTo: 'alice',
        humanWaiting: true,
      },
      createdAt: 330,
    });
    expect(client.state.approvalEventsByConversation.get(chanId)?.[0]?.status).toBe('pending');

    await client.applyEvent({
      id: 'evt-acme-5',
      seq: 5,
      orgId: 'org-acme' as OrgId,
      conversationId: chanId,
      type: 'approval.decided',
      payload: {
        approvalId: 'apr-1',
        status: 'approved',
        executionStatus: 'unknown',
        executionError: 'ETIMEDOUT',
        humanWaiting: false,
      },
      createdAt: 340,
    });
    const updated = client.state.approvalEventsByConversation.get(chanId)?.[0];
    expect(updated?.status).toBe('approved');
    expect(updated?.executionStatus).toBe('unknown');

    // Canonical decision.* stream events also update approvalEventsByConversation.
    await client.applyEvent({
      id: 'evt-acme-6',
      seq: 6,
      orgId: 'org-acme' as OrgId,
      conversationId: chanId,
      type: 'decision.uncertain',
      payload: {
        decisionId: 'dec-rt-1',
        state: 'uncertain',
        error: 'ETIMEDOUT canonical',
        conversationApproval: true,
      },
      createdAt: 350,
    });
    const canonicalDec = client.state.approvalEventsByConversation
      .get(chanId)
      ?.find((a) => a.id === 'dec-rt-1');
    expect(canonicalDec?.executionStatus).toBe('unknown');
    expect(canonicalDec?.executionError).toBe('ETIMEDOUT canonical');

    for (const [index, payload] of [
      {
        decisionId: 'dec-clarification',
        purpose: 'clarification',
        title: 'Which deployment target?',
      },
      {
        decisionId: 'dec-unmarked-approval-purpose',
        purpose: 'approval',
        title: 'Not owned by the binary conversation facade',
      },
    ].entries()) {
      await client.applyEvent({
        id: `evt-non-binary-${index}`,
        seq: 7 + index,
        orgId: 'org-acme' as OrgId,
        conversationId: chanId,
        type: 'decision.requested',
        payload,
        createdAt: 360 + index,
      });
    }
    const realtimeApprovalIds = client.state.approvalEventsByConversation
      .get(chanId)
      ?.map((approval) => approval.id);
    expect(realtimeApprovalIds).not.toContain('dec-clarification');
    expect(realtimeApprovalIds).not.toContain('dec-unmarked-approval-purpose');

    // Reconnect automatically re-subscribes active channels and resumes from lastSeq.
    handlers.onOpen();
    expect(sent).toContainEqual({ type: 'resume', sinceSeq: 8 });
    expect(sent).toContainEqual({ type: 'subscribe', conversationId: chanId });
  });

  it('uses authoritative decision states and preserves structured metadata for denied and cancelled events', async () => {
    const transport: RealtimeTransportPort = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      send: vi.fn(),
    };
    const orgId = 'org-decisions' as OrgId;
    const chanId = 'chan-decisions' as ConversationId;
    const client = new RealtimeClient({
      orgId,
      userId: 'alice' as UserId,
      transport,
    });
    const questions = [{
      id: 'q-rollout',
      question: 'Choose a rollout',
      isMultiSelect: false,
      options: [{ id: 'canary', label: 'Canary', isRecommended: true }],
      allowWriteIn: true,
    }];

    await client.applyEvent({
      id: 'evt-decision-denied-requested',
      seq: 1,
      orgId,
      conversationId: chanId,
      type: 'decision.requested',
      payload: {
        decisionId: 'dec-denied',
        conversationApproval: true,
        state: 'pending',
        revision: 4,
        title: 'Choose a rollout',
        requestedBy: 'agent-release',
        questions,
      },
      createdAt: 100,
    });
    await client.applyEvent({
      id: 'evt-decision-denied-answered',
      seq: 2,
      orgId,
      conversationId: chanId,
      type: 'decision.answered',
      payload: {
        decisionId: 'dec-denied',
        conversationApproval: true,
        state: 'denied',
        revision: 5,
        answers: [{ questionId: 'q-rollout', selectedOptionIds: ['canary'] }],
      },
      createdAt: 110,
    });

    const denied = client.state.approvalEventsByConversation
      .get(chanId)
      ?.find((item) => item.id === 'dec-denied');
    expect(denied).toMatchObject({
      id: 'dec-denied',
      decisionId: 'dec-denied',
      source: 'decision',
      state: 'denied',
      decisionState: 'denied',
      status: 'rejected',
      humanWaiting: false,
      revision: 5,
      title: 'Choose a rollout',
      requestedBy: 'agent-release',
      questions,
      answers: [{ questionId: 'q-rollout', selectedOptionIds: ['canary'] }],
    });

    await client.applyEvent({
      id: 'evt-decision-cancelled-requested',
      seq: 3,
      orgId,
      conversationId: chanId,
      type: 'decision.requested',
      payload: {
        decisionId: 'dec-cancelled',
        conversationApproval: true,
        state: 'pending',
        revision: 1,
      },
      createdAt: 120,
    });
    await client.applyEvent({
      id: 'evt-decision-cancelled',
      seq: 4,
      orgId,
      conversationId: chanId,
      type: 'decision.cancelled',
      payload: {
        decisionId: 'dec-cancelled',
        conversationApproval: true,
        state: 'cancelled',
        revision: 1,
      },
      createdAt: 130,
    });
    expect(client.state.approvalEventsByConversation
      .get(chanId)
      ?.find((item) => item.id === 'dec-cancelled')).toMatchObject({
        state: 'cancelled',
        decisionState: 'cancelled',
        status: 'rejected',
      });

    await client.applyEvent({
      id: 'evt-decision-no-state-requested',
      seq: 5,
      orgId,
      conversationId: chanId,
      type: 'decision.requested',
      payload: {
        decisionId: 'dec-no-state',
        conversationApproval: true,
        state: 'pending',
        revision: 1,
      },
      createdAt: 140,
    });
    await client.applyEvent({
      id: 'evt-decision-no-state-answered',
      seq: 6,
      orgId,
      conversationId: chanId,
      type: 'decision.answered',
      payload: {
        decisionId: 'dec-no-state',
        conversationApproval: true,
        revision: 2,
      },
      createdAt: 150,
    });
    expect(client.state.approvalEventsByConversation
      .get(chanId)
      ?.find((item) => item.id === 'dec-no-state')).toMatchObject({
        state: 'answered',
        decisionState: 'answered',
        status: 'approved',
        humanWaiting: false,
        revision: 2,
      });

    await client.applyEvent({
      id: 'evt-decision-completed-no-state',
      seq: 7,
      orgId,
      conversationId: chanId,
      type: 'decision.completed',
      payload: {
        decisionId: 'dec-completed-no-state',
        conversationApproval: true,
        revision: 3,
      },
      createdAt: 160,
    });
    expect(client.state.approvalEventsByConversation
      .get(chanId)
      ?.find((item) => item.id === 'dec-completed-no-state')).toMatchObject({
        state: 'completed',
        decisionState: 'completed',
        status: 'approved',
        humanWaiting: false,
        executionStatus: 'succeeded',
        revision: 3,
      });
  });

  it('reconnects BrowserWebSocketRealtimeTransport automatically after unexpected close and restores subscriptions', async () => {
    const sockets: Array<{
      readonly sent: Array<Record<string, unknown>>;
      readyState: number;
      listeners: Map<string, Array<(ev: unknown) => void>>;
      emit: (event: string, data?: unknown) => void;
      close: () => void;
      send: (raw: string) => void;
      addEventListener: (event: string, cb: (ev: unknown) => void) => void;
    }> = [];

    class FakeWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSED = 3;
      readyState = 0;
      readonly sent: Array<Record<string, unknown>> = [];
      readonly listeners = new Map<string, Array<(ev: unknown) => void>>();
      constructor(_url: string) {
        sockets.push(this);
      }
      addEventListener(event: string, cb: (ev: unknown) => void): void {
        const list = this.listeners.get(event) ?? [];
        list.push(cb);
        this.listeners.set(event, list);
      }
      send(raw: string): void {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }
      close(): void {
        this.readyState = 3;
        this.emit('close');
      }
      emit(event: string, data?: unknown): void {
        for (const cb of this.listeners.get(event) ?? []) {
          cb(data ?? {});
        }
      }
    }

    vi.stubGlobal('WebSocket', FakeWebSocket);
    try {
      const transport = new BrowserWebSocketRealtimeTransport('ws://localhost:9999/ws', {
        reconnectBaseMs: 20,
      });
      const client = new RealtimeClient({
        orgId: 'org-acme' as OrgId,
        userId: 'alice' as UserId,
        transport,
      });

      const chanId = 'chan-reconn' as ConversationId;
      client.connect();
      client.subscribeChannel(chanId);

      expect(sockets).toHaveLength(1);
      sockets[0]!.readyState = FakeWebSocket.OPEN;
      sockets[0]!.emit('open');
      expect(sockets[0]!.sent).toContainEqual({ type: 'resume', sinceSeq: 0 });
      expect(sockets[0]!.sent).toContainEqual({ type: 'subscribe', conversationId: chanId });

      // Simulate unexpected close of dedicated WS.
      sockets[0]!.readyState = FakeWebSocket.CLOSED;
      sockets[0]!.emit('close');
      expect(client.state.connected).toBe(false);

      // Wait for automatic reconnect timer to open socket #2.
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(sockets).toHaveLength(2);
      sockets[1]!.readyState = FakeWebSocket.OPEN;
      sockets[1]!.emit('open');

      expect(client.state.connected).toBe(true);
      expect(sockets[1]!.sent).toContainEqual({ type: 'resume', sinceSeq: 0 });
      expect(sockets[1]!.sent).toContainEqual({ type: 'subscribe', conversationId: chanId });

      client.disconnect();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fails closed and reports disconnection when the Electron ticket IPC rejects', async () => {
    const electron = vi.spyOn(desktopBridge, 'isElectron', 'get').mockReturnValue(true);
    const ticket = vi.spyOn(desktopBridge, 'sendIpc').mockRejectedValue(new Error('ticket rejected'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const webSocket = vi.fn();
    vi.stubGlobal('WebSocket', webSocket);
    try {
      const { TokenAwareWebSocketRealtimeTransport } = await import(
        '../src/presentation/zones/conversations/WorkspaceConversationsView'
      );
      const onClose = vi.fn();
      const transport = new TokenAwareWebSocketRealtimeTransport('ws://127.0.0.1:18789/ws', '');
      transport.connect({
        onOpen: vi.fn(),
        onClose,
        onEvent: vi.fn(),
        onResume: vi.fn(),
      });

      await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(ticket).toHaveBeenCalledWith('gateway:realtime-ticket');
      expect(webSocket).not.toHaveBeenCalled();
      transport.disconnect();
    } finally {
      electron.mockRestore();
      ticket.mockRestore();
      warning.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
