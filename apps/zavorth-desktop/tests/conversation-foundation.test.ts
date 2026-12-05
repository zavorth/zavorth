import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientId,
  ConversationTarget,
  SessionSendResult,
  UserId,
} from '@zavorth/gateway-client-core';
import {
  AuthorizationError,
  AuthorizationService,
  type ConversationAccess,
} from '../src/core/authorization/AuthorizationService';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  activeSessionIdStore,
  chatSessionIdStore,
  clearConversationSelection,
  createDirectConversationTarget,
  createRoomConversationTarget,
  selectedConversationStore,
  selectRoomConversation,
} from '../src/core/conversation/ConversationStore';
import {
  ConversationService,
  buildConversationSendResult,
  serializePersistedResult,
  toChatAttachments,
  toConversationAttachments,
  type ConversationDeliveryPort,
} from '../src/core/conversation/ConversationService';

const localTarget = () => createDirectConversationTarget({ id: 'session-local', backend: 'local' });
const clientId = (value: string) => value as ClientId;
const userId = (value: string) => value as UserId;

function allowedAuthorization() {
  return {
    actorId: userId('user-local'),
    authorize: vi.fn(),
  };
}

function deliveryPort(overrides: Partial<ConversationDeliveryPort> = {}): ConversationDeliveryPort {
  return {
    sendDirect: vi.fn(async ({ target }) => ({
      ok: true,
      sessionId: target.sessionId,
      messageId: 'message-local-1',
      status: 'dispatched',
    })),
    sendRoom: vi.fn(async ({ target }) => ({
      groupId: target.groupId,
      policy: 'auto',
      reason: 'policy=auto; content=session-a',
      recipients: ['session-a'],
      assignments: [{ sessionId: 'session-a', ok: true }],
    })),
    deliverMention: vi.fn(async () => {}),
    ...overrides,
  } as ConversationDeliveryPort;
}

function serviceWith(
  target: ConversationTarget,
  delivery: ConversationDeliveryPort,
  authorization = allowedAuthorization(),
) {
  return new ConversationService({
    selection: { get: () => target },
    delivery,
    authorization,
    idempotencyCapacity: 8,
  });
}

describe('ConversationStore', () => {
  beforeEach(() => clearConversationSelection());

  it('keeps the legacy session, gateway and room views on one selection', () => {
    activeSessionIdStore.set('session-local');
    expect(selectedConversationStore.get()).toMatchObject({
      id: 'session-local',
      kind: 'direct',
      backend: 'local',
      orgId: 'org-personal',
    });

    chatSessionIdStore.set('session-gateway');
    expect(activeSessionIdStore.get()).toBe('session-gateway');
    expect(activeGroupIdStore.get()).toBeNull();
    expect(selectedConversationStore.get()).toMatchObject({ backend: 'gateway' });

    selectRoomConversation({ id: 'room-1', memberSessionIds: ['session-a', 'session-b'] });
    expect(activeSessionIdStore.get()).toBe('room-1');
    expect(chatSessionIdStore.get()).toBeNull();
    expect(activeGroupIdStore.get()).toBe('room-1');
  });

  it('supports legacy room writers in either order without splitting the selection', () => {
    activeGroupMembersStore.set(['session-a', 'session-b']);
    expect(selectedConversationStore.get()).toBeNull();
    activeGroupIdStore.set('room-legacy');

    expect(selectedConversationStore.get()).toMatchObject({
      id: 'room-legacy',
      kind: 'channel',
      memberSessionIds: ['session-a', 'session-b'],
    });

    chatSessionIdStore.set(null);
    expect(activeGroupIdStore.get()).toBe('room-legacy');
  });
});

describe('AuthorizationService', () => {
  const admin = { userId: userId('user-admin'), orgId: 'org-personal', role: 'admin' } as const;

  function authorizationFor(conversation: ConversationAccess, actor = admin) {
    return new AuthorizationService({
      actor,
      resolveConversation: () => conversation,
    });
  }

  it('lets an administrator read a private channel without granting write access', () => {
    const authorization = authorizationFor({
      orgId: 'org-personal',
      kind: 'channel',
      visibility: 'private',
      memberIds: [userId('user-member')],
    });
    const target = createRoomConversationTarget({ id: 'room-private', memberSessionIds: ['session-a'] });

    expect(() => authorization.authorize(target, 'read')).not.toThrow();
    expect(() => authorization.authorize(target, 'write')).toThrowError(AuthorizationError);
  });

  it('never elevates an administrator into another people direct message', () => {
    const authorization = authorizationFor({
      orgId: 'org-personal',
      kind: 'direct',
      participantIds: [userId('user-a'), userId('user-b')],
    });

    expect(() => authorization.authorize(localTarget(), 'read')).toThrowError(
      expect.objectContaining({ code: 'direct_forbidden' }),
    );
  });

  it('rejects cross-organization access before channel visibility is considered', () => {
    const authorization = authorizationFor({
      orgId: 'org-other',
      kind: 'channel',
      visibility: 'public',
      memberIds: [],
    });

    expect(() => authorization.authorize(localTarget(), 'read')).toThrowError(
      expect.objectContaining({ code: 'cross_org' }),
    );
  });
});

describe('ConversationService', () => {
  it('sends a direct message through one delivery port and returns its real receipt', async () => {
    const delivery = deliveryPort();
    const service = serviceWith(localTarget(), delivery);

    const result = await service.send({ message: '  hello agent  ', clientId: clientId('client-1') });

    expect(delivery.sendDirect).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      message: 'hello agent',
      clientId: 'client-1',
    }));
    expect(result).toMatchObject({
      status: 'dispatched',
      backend: 'local',
      messageId: 'message-local-1',
      clientId: 'client-1',
    });
  });

  it('deduplicates concurrent and repeated retries with the same organization, actor and client id', async () => {
    let resolveDelivery: ((value: SessionSendResult) => void) | undefined;
    const sendDirect = vi.fn(() => new Promise<SessionSendResult>((resolve) => {
      resolveDelivery = resolve;
    }));
    const delivery = deliveryPort({ sendDirect });
    const service = serviceWith(localTarget(), delivery);

    const first = service.send({ message: 'hello', clientId: clientId('client-retry') });
    const second = service.send({ message: 'hello', clientId: clientId('client-retry') });
    resolveDelivery?.({ ok: true, sessionId: 'session-local' });
    const [firstResult, secondResult] = await Promise.all([first, second]);
    const repeated = await service.send({ message: 'hello', clientId: clientId('client-retry') });

    expect(sendDirect).toHaveBeenCalledTimes(1);
    expect(secondResult).toEqual(firstResult);
    expect(repeated).toEqual(firstResult);
  });

  it('rejects reuse of a client id for a different payload', async () => {
    const delivery = deliveryPort();
    const service = serviceWith(localTarget(), delivery);
    await service.send({ message: 'first', clientId: clientId('client-conflict') });

    await expect(service.send({ message: 'changed', clientId: clientId('client-conflict') }))
      .rejects.toMatchObject({ code: 'idempotency_conflict' });
    expect(delivery.sendDirect).toHaveBeenCalledTimes(1);
  });

  it('validates empty input and stops unauthorized sends before delivery', async () => {
    const delivery = deliveryPort();
    const authorization = {
      actorId: userId('user-local'),
      authorize: vi.fn(() => {
        throw new AuthorizationError('direct_forbidden', 'Direct message forbidden.');
      }),
    };
    const service = serviceWith(localTarget(), delivery, authorization);

    await expect(service.send({ message: ' ', clientId: clientId('client-empty') }))
      .rejects.toMatchObject({ code: 'empty_message' });
    await expect(service.send({ message: 'hello', clientId: clientId('client-denied') }))
      .rejects.toMatchObject({ code: 'direct_forbidden' });
    expect(delivery.sendDirect).not.toHaveBeenCalled();
  });

  it('uses the shared mention grammar for direct messages but never fans out a room in the desktop', async () => {
    const delivery = deliveryPort();
    const directService = serviceWith(localTarget(), delivery);
    const mentionCandidates = [
      { sessionId: 'session-active', agentId: 'active-agent', name: 'Active Agent', role: 'Generalist' },
      { sessionId: 'session-security', agentId: 'security-auditor', name: 'Security Auditor', role: 'Security' },
    ];

    await directService.send({
      message: '@active-agent and @security-auditor review this',
      clientId: clientId('client-mentions'),
      mentionCandidates,
      activeAgentId: 'active-agent',
    });
    expect(delivery.deliverMention).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      agentId: 'security-auditor',
    }));

    const roomTarget = createRoomConversationTarget({ id: 'room-1', memberSessionIds: ['session-security'] });
    const roomService = serviceWith(roomTarget, delivery);
    await roomService.send({
      message: '@security-auditor review this',
      clientId: clientId('client-room'),
      mentionCandidates,
    });
    expect(delivery.sendRoom).toHaveBeenCalledTimes(1);
    expect(delivery.deliverMention).toHaveBeenCalledTimes(1);
  });

  it('reports rejected and partial deliveries honestly', async () => {
    const rejectedDelivery = deliveryPort({
      sendDirect: vi.fn(async ({ target }) => ({ ok: false, sessionId: target.sessionId })),
    });
    const rejected = await serviceWith(localTarget(), rejectedDelivery).send({
      message: 'hello',
      clientId: clientId('client-rejected'),
    });
    expect(rejected.status).toBe('rejected');

    const partialDelivery = deliveryPort({
      sendRoom: vi.fn(async ({ target }) => ({
        groupId: target.groupId,
        policy: 'everyone',
        reason: 'policy=everyone',
        recipients: ['session-a', 'session-b'],
        assignments: [
          { sessionId: 'session-a', ok: true },
          { sessionId: 'session-b', ok: false, error: 'offline' },
        ],
      })),
    });
    const roomTarget = createRoomConversationTarget({ id: 'room-1', memberSessionIds: ['session-a'] });
    const partial = await serviceWith(roomTarget, partialDelivery).send({
      message: 'hello',
      clientId: clientId('client-partial'),
    });
    expect(partial.status).toBe('partial');
  });
});

describe('attachment wire mapping', () => {
  const receipt = {
    uploadId: 'upl_voice_1',
    filePath: 'C:/uploads/upl_voice_1-voice.wav',
    byteSize: 253_340,
    sha256: '3f786850e387550fdab836ed7e6dc881de23001b8f9c7c1e0f5a2d4b9c6e8a71',
    mimeType: 'audio/wav',
  } as const;

  it('keeps the upload identity on the wire so the host can read the real bytes', () => {
    const [wire] = toChatAttachments([
      {
        name: 'voice.wav',
        mimeType: 'audio/wav',
        size: receipt.byteSize,
        uploadReceipt: receipt,
      },
    ]) ?? [];

    expect(wire).toMatchObject({
      id: 'upl_voice_1',
      kind: 'audio',
      name: 'voice.wav',
      mimeType: 'audio/wav',
      sizeBytes: receipt.byteSize,
      filePath: receipt.filePath,
      uploadId: 'upl_voice_1',
      uploadReceipt: receipt,
    });
  });

  it('round-trips the receipt back into a conversation attachment', () => {
    const [conversation] = toConversationAttachments([
      {
        id: 'upl_voice_1',
        kind: 'audio',
        name: 'voice.wav',
        mimeType: 'audio/wav',
        sizeBytes: receipt.byteSize,
        uploadReceipt: receipt,
      },
    ]) ?? [];

    expect(conversation).toEqual({
      name: 'voice.wav',
      mimeType: 'audio/wav',
      size: receipt.byteSize,
      uploadReceipt: receipt,
    });
  });

  it('does not invent upload fields for inline-only attachments', () => {
    const [wire] = toChatAttachments([
      {
        name: 'note.txt',
        mimeType: 'text/plain',
        size: 4,
        textContent: 'note',
      },
    ]) ?? [];

    expect(wire).toMatchObject({ previewText: 'note', name: 'note.txt' });
    expect(wire).not.toHaveProperty('uploadId');
    expect(wire).not.toHaveProperty('uploadReceipt');
  });
});

describe('persisted delivery receipts', () => {
  it('persists only durable fields instead of the huge Gateway presentation payload', () => {
    const target = createDirectConversationTarget({ id: 'session-snapshot', backend: 'gateway' });
    const raw = {
      ok: true,
      sessionId: 'session-snapshot',
      status: 'accepted',
      snapshot: { history: 'x'.repeat(2_000_000), inlineAudio: 'y'.repeat(7_000_000) },
      resourceImpact: { files: ['z'.repeat(2_000_000)] },
      modeEscalation: { snapshot: { transcript: 'w'.repeat(2_000_000) } },
      onboarding: { preview: { body: 'v'.repeat(2_000_000) } },
    } as unknown as SessionSendResult;
    const result = buildConversationSendResult({
      target,
      clientId: clientId('client-snapshot'),
      raw,
      attachments: [
        {
          name: 'voice.wav',
          mimeType: 'audio/wav',
          size: 10,
          textContent: 'u'.repeat(2_000_000),
          uploadReceipt: {
            uploadId: 'upl_1',
            filePath: '/uploads/upl_1-voice.wav',
            byteSize: 10,
            sha256: 'a'.repeat(64),
            mimeType: 'audio/wav',
          },
        },
      ],
    });

    const serialized = serializePersistedResult(result);
    expect(serialized.length).toBeLessThan(100_000);
    expect(serialized).not.toContain('"snapshot"');
    expect(serialized).not.toContain('resourceImpact');
    expect(serialized).not.toContain('modeEscalation');
    expect(serialized).not.toContain('textContent');
    expect(JSON.parse(serialized).raw).toEqual({
      ok: true,
      sessionId: 'session-snapshot',
      status: 'accepted',
    });
    expect(JSON.parse(serialized).attachments).toEqual([
      {
        name: 'voice.wav',
        mimeType: 'audio/wav',
        size: 10,
        uploadReceipt: {
          uploadId: 'upl_1',
          filePath: '/uploads/upl_1-voice.wav',
          byteSize: 10,
          sha256: 'a'.repeat(64),
          mimeType: 'audio/wav',
        },
      },
    ]);
  });
});
