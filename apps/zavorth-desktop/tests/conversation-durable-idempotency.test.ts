import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientId,
  ConversationPersistencePort,
  SessionSendResult,
} from '@zavorth/gateway-client-core';
import { AuthorizationService } from '../src/core/authorization/AuthorizationService';
import { ConversationService, type ConversationDeliveryPort } from '../src/core/conversation/ConversationService';
import {
  createDirectConversationTarget,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
} from '../src/core/conversation/ConversationStore';
import { conversationMessageId } from '../src/core/conversation/ConversationRecordFactory';
import { IpcConversationPersistence } from '../src/core/conversation/DesktopConversationPersistence';
import {
  createConversationIpcHandlers,
  LOCAL_USER_ID as MAIN_USER_ID,
} from '../electron/bridge/conversation/ConversationBridge';
import { SqliteConversationRepository } from '../electron/bridge/conversation/SqliteConversationRepository';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}));

const repositories: SqliteConversationRepository[] = [];
const directories: string[] = [];

afterEach(() => {
  for (const repository of repositories.splice(0)) repository.close();
  for (const directory of directories.splice(0)) {
    for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
    fs.rmdirSync(directory);
  }
});

describe('durable ConversationService idempotency', () => {
  it('replays a completed delivery after both service and database restart without sending twice', async () => {
    const databasePath = temporaryDatabase();
    let repository = openRepository(databasePath);
    const firstDelivery = deliveryPort();
    const firstService = serviceWith(ipcPersistence(repository), firstDelivery);
    const target = createDirectConversationTarget({ id: 'session-restart', backend: 'local' });
    const clientId = 'client-restart' as ClientId;

    const first = await firstService.send({ target, message: 'hello', clientId });
    expect(first.status).toBe('dispatched');
    expect(firstDelivery.sendDirect).toHaveBeenCalledTimes(1);
    repository.close();

    repository = openRepository(databasePath);
    const secondDelivery = deliveryPort();
    const secondService = serviceWith(ipcPersistence(repository), secondDelivery);
    const replayed = await secondService.send({ target, message: 'hello', clientId });

    expect(replayed).toEqual(first);
    expect(secondDelivery.sendDirect).not.toHaveBeenCalled();
    expect(repository.listMessages({ orgId: PERSONAL_ORG_ID, channelId: target.id })).toMatchObject([{
      id: conversationMessageId(clientId),
      orgId: 'org-personal',
      clientId: 'client-restart',
      body: 'hello',
      author: { type: 'person', id: MAIN_USER_ID },
    }]);

    await expect(secondService.send({ target, message: 'changed', clientId }))
      .rejects.toMatchObject({ code: 'idempotency_conflict' });
    expect(secondDelivery.sendDirect).not.toHaveBeenCalled();
  });

  it('does not blindly retry an ambiguous failure with the same client id', async () => {
    const repository = openRepository(temporaryDatabase());
    const persistence = ipcPersistence(repository);
    const target = createDirectConversationTarget({ id: 'session-failure', backend: 'gateway' });
    const clientId = 'client-failure' as ClientId;
    const failedDelivery = deliveryPort({
      sendDirect: vi.fn(async () => { throw new Error('connection lost'); }),
    });

    await expect(serviceWith(persistence, failedDelivery).send({ target, message: 'hello', clientId }))
      .rejects.toThrow('connection lost');

    const retryDelivery = deliveryPort();
    const retryService = serviceWith(persistence, retryDelivery);
    await expect(retryService.send({ target, message: 'hello', clientId }))
      .rejects.toMatchObject({ code: 'idempotency_unresolved' });
    expect(retryDelivery.sendDirect).not.toHaveBeenCalled();

    await expect(retryService.send({
      target,
      message: 'hello',
      clientId: 'client-new-attempt' as ClientId,
    })).resolves.toMatchObject({ status: 'dispatched' });
    expect(retryDelivery.sendDirect).toHaveBeenCalledTimes(1);
  });

  it('rejects a concurrent retry from another service while the first delivery is pending', async () => {
    const repository = openRepository(temporaryDatabase());
    let finishDelivery: ((result: SessionSendResult) => void) | undefined;
    const pendingDelivery = deliveryPort({
      sendDirect: vi.fn(() => new Promise<SessionSendResult>((resolve) => {
        finishDelivery = resolve;
      })),
    });
    const target = createDirectConversationTarget({ id: 'session-pending', backend: 'local' });
    const clientId = 'client-pending' as ClientId;
    const first = serviceWith(ipcPersistence(repository), pendingDelivery)
      .send({ target, message: 'hello', clientId });
    await vi.waitFor(() => expect(pendingDelivery.sendDirect).toHaveBeenCalledTimes(1));

    const competingDelivery = deliveryPort();
    await expect(serviceWith(ipcPersistence(repository), competingDelivery)
      .send({ target, message: 'hello', clientId }))
      .rejects.toMatchObject({ code: 'idempotency_pending' });
    expect(competingDelivery.sendDirect).not.toHaveBeenCalled();

    finishDelivery?.({ ok: true, sessionId: 'session-pending', status: 'dispatched' });
    await expect(first).resolves.toMatchObject({ clientId: 'client-pending' });
  });
});

function serviceWith(
  persistence: ConversationPersistencePort,
  delivery: ConversationDeliveryPort,
): ConversationService {
  return new ConversationService({
    selection: { get: () => null },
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

function deliveryPort(overrides: Partial<ConversationDeliveryPort> = {}): ConversationDeliveryPort {
  return {
    sendDirect: vi.fn(async ({ target, clientId }) => ({
      ok: true,
      sessionId: target.sessionId,
      messageId: conversationMessageId(clientId),
      status: 'dispatched',
    })),
    sendRoom: vi.fn(async ({ target }) => ({
      groupId: target.groupId,
      policy: 'everyone',
      reason: 'test',
      recipients: target.memberSessionIds,
      assignments: target.memberSessionIds.map((sessionId) => ({ sessionId, ok: true })),
    })),
    deliverMention: vi.fn(async () => {}),
    ...overrides,
  } as ConversationDeliveryPort;
}

function ipcPersistence(repository: SqliteConversationRepository): ConversationPersistencePort {
  const handlers = createConversationIpcHandlers(repository);
  const sendIpc = async <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload,
  ): Promise<TResult> => {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`No test IPC handler for ${channel}`);
    return await handler(payload) as TResult;
  };
  return new IpcConversationPersistence({ sendIpc });
}

function temporaryDatabase(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-idempotency-'));
  directories.push(directory);
  return path.join(directory, 'conversations.sqlite');
}

function openRepository(databasePath: string): SqliteConversationRepository {
  const repository = new SqliteConversationRepository(databasePath);
  repositories.push(repository);
  return repository;
}
