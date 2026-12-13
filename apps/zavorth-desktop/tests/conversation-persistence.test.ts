import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Channel,
  ClientId,
  ConversationSubmissionStart,
  Message,
  OrgId,
  UserId,
} from '@zavorth/gateway-client-core';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts';
import {
  createConversationIpcHandlers,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
} from '../electron/bridge/conversation/ConversationBridge';
import { migrateLegacyGroupsToChannels } from '../electron/bridge/conversation/LegacyGroupMigration';
import { SqliteConversationRepository } from '../electron/bridge/conversation/SqliteConversationRepository';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}));

const repositories: SqliteConversationRepository[] = [];
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const repository of repositories.splice(0)) repository.close();
  for (const directory of temporaryDirectories.splice(0)) {
    for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
    fs.rmdirSync(directory);
  }
});

describe('SQLite conversation persistence', () => {
  it('persists every Phase 1 entity with orgId and restores it after reopening the file', () => {
    const databasePath = temporaryDatabase();
    const repository = openRepository(databasePath);
    const direct = channel('org-a', 'session-a');
    repository.upsertChannel(direct);
    repository.upsertMessage(message(direct, 'message-1', 'hello'));
    repository.upsertChannelReads({
      orgId: direct.orgId,
      channelId: direct.id,
      userId: user('user-a'),
      lastReadMessageId: message(direct, 'message-1', 'hello').id,
      lastReadAt: 11,
      muted: true,
      updatedAt: 12,
    });
    repository.upsertThreadReads({
      orgId: direct.orgId,
      channelId: direct.id,
      threadId: message(direct, 'message-1', 'hello').id,
      userId: user('user-a'),
      lastReadMessageId: null,
      lastReadAt: null,
      updatedAt: 13,
    });
    repository.upsertPresence({
      orgId: direct.orgId,
      subject: { type: 'agent', id: 'agent-a' },
      status: 'busy',
      lastSeenAt: 14,
      updatedAt: 15,
    });
    repository.close();

    const restored = openRepository(databasePath);
    const channels = restored.listChannels(org('org-a'));
    const messages = restored.listMessages({ orgId: org('org-a'), channelId: direct.id });
    const channelReads = restored.getChannelReads(org('org-a'), direct.id, user('user-a'));
    const threadReads = restored.getThreadReads(
      org('org-a'),
      direct.id,
      String(message(direct, 'message-1', 'hello').id),
      user('user-a'),
    );
    const presence = restored.listPresence(org('org-a'));

    expect(channels).toHaveLength(1);
    expect(messages).toHaveLength(1);
    expect(channelReads).toMatchObject({ orgId: 'org-a', muted: true, lastReadAt: 11 });
    expect(threadReads).toMatchObject({ orgId: 'org-a', lastReadMessageId: null });
    expect(presence).toMatchObject([{ orgId: 'org-a', status: 'busy' }]);
    for (const entity of [channels[0], messages[0], channelReads, threadReads, presence[0]]) {
      expect(entity?.orgId).toBe('org-a');
    }
    expect(restored.listChannels(org('org-b'))).toEqual([]);
    expect(restored.listMessages({ orgId: org('org-b'), channelId: direct.id })).toEqual([]);
    expect(restored.getChannelReads(org('org-b'), direct.id, user('user-a'))).toBeNull();
    expect(restored.listPresence(org('org-b'))).toEqual([]);
  });

  it('roundtrips saved sessions and message metadata through concrete IPC handlers after restart', () => {
    const databasePath = temporaryDatabase();
    let repository = openRepository(databasePath);
    let handlers = createConversationIpcHandlers(repository);
    const saved = {
      id: 'session-restart',
      orgId: 'org-personal',
      backend: 'local',
      projectId: 'project-a',
      title: 'Durable session',
      isPinned: true,
      createdAt: 100,
      updatedAt: 200,
      modelId: 'model-a',
      cwd: 'C:\\workspace',
      messages: [{
        id: 'message-restart',
        orgId: 'org-personal',
        sessionId: 'session-restart',
        role: 'assistant',
        content: 'persisted answer',
        timestamp: 150,
        clientId: 'client-restart',
        author: { type: 'agent', id: 'agent-a' },
        thoughts: 'reasoning',
        metadataJson: JSON.stringify({ thoughts: 'reasoning', tokenomics: { totalTokens: 42 } }),
      }],
    };

    expect(handlers.get(IPC_CHANNELS.SESSION_SAVE)?.({ session: saved })).toEqual({ success: true });
    repository.close();
    repository = openRepository(databasePath);
    handlers = createConversationIpcHandlers(repository);
    const records = handlers.get(IPC_CHANNELS.SESSION_LIST_ALL)?.(undefined) as unknown as Array<Record<string, unknown>>;

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: 'session-restart',
      orgId: 'org-personal',
      title: 'Durable session',
      isPinned: true,
      projectId: 'project-a',
    });
    expect(records[0]?.messages).toMatchObject([{
      id: 'message-restart',
      orgId: 'org-personal',
      content: 'persisted answer',
      clientId: 'client-restart',
      thoughts: 'reasoning',
    }]);
  });

  it('migrates legacy groups idempotently, preserves JSON and defaults version 1 routing', () => {
    const directory = temporaryDirectory();
    const databasePath = path.join(directory, 'conversations.sqlite');
    const sourcePath = path.join(directory, 'groups.json');
    const source = `${JSON.stringify({
      version: 1,
      groups: [{
        id: 'group-legacy',
        name: 'Legacy room',
        sessionIds: ['session-a', 'session-a', 'session-b'],
        leaderSessionId: 'session-a',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      }],
    }, null, 2)}\n`;
    fs.writeFileSync(sourcePath, source, 'utf8');
    const repository = openRepository(databasePath);

    expect(migrateLegacyGroupsToChannels(repository, sourcePath, PERSONAL_ORG_ID, LOCAL_USER_ID))
      .toMatchObject({ imported: 1 });
    repository.close();
    const restored = openRepository(databasePath);
    expect(migrateLegacyGroupsToChannels(restored, sourcePath, PERSONAL_ORG_ID, LOCAL_USER_ID))
      .toMatchObject({ imported: 1 });

    const channels = restored.listChannels(PERSONAL_ORG_ID);
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({
      id: 'group-legacy',
      orgId: 'org-personal',
      kind: 'channel',
      visibility: 'private',
      routing: 'everyone',
      memberSessionIds: ['session-a', 'session-b'],
      leaderSessionId: 'session-a',
    });
    expect(fs.readFileSync(sourcePath, 'utf8')).toBe(source);
  });

  it('rejects malformed legacy groups without partially importing the batch', () => {
    const directory = temporaryDirectory();
    const sourcePath = path.join(directory, 'groups.json');
    fs.writeFileSync(sourcePath, JSON.stringify({
      version: 2,
      groups: [
        { id: 'valid', name: 'Valid', routing: 'auto', sessionIds: [] },
        { id: 'invalid', name: 'Invalid', routing: 'lead', sessionIds: ['session-a'], leaderSessionId: 'other' },
      ],
    }), 'utf8');
    const repository = openRepository(path.join(directory, 'conversations.sqlite'));

    expect(() => migrateLegacyGroupsToChannels(repository, sourcePath, PERSONAL_ORG_ID, LOCAL_USER_ID))
      .toThrow(/leader outside/);
    expect(repository.listChannels(PERSONAL_ORG_ID)).toEqual([]);
  });

  it('reserves a message and its idempotency key atomically and replays the real receipt after restart', () => {
    const databasePath = temporaryDatabase();
    const repository = openRepository(databasePath);
    const input = submission('client-restart', 'hello');
    expect(repository.beginSubmission(input)).toEqual({ status: 'started' });
    expect(repository.listMessages({ orgId: PERSONAL_ORG_ID, channelId: input.channel.id }))
      .toMatchObject([{ clientId: 'client-restart', body: 'hello' }]);
    repository.completeSubmission({
      key: input.key,
      resultJson: JSON.stringify({ status: 'accepted', raw: { ok: true } }),
      updatedAt: 2_000,
    });
    repository.close();

    const restored = openRepository(databasePath);
    expect(restored.beginSubmission(input)).toEqual({
      status: 'replay',
      resultJson: JSON.stringify({ status: 'accepted', raw: { ok: true } }),
    });
    expect(restored.beginSubmission({ ...input, fingerprint: 'different' })).toEqual({ status: 'conflict' });
    expect(restored.listMessages({ orgId: PERSONAL_ORG_ID, channelId: input.channel.id })).toHaveLength(1);
  });

  it('serializes competing connections and preserves failed submissions as unresolved', () => {
    const databasePath = temporaryDatabase();
    const first = openRepository(databasePath);
    const second = openRepository(databasePath);
    const input = submission('client-concurrent', 'hello');

    expect(first.beginSubmission(input)).toEqual({ status: 'started' });
    expect(second.beginSubmission(input)).toEqual({ status: 'pending' });
    first.completeSubmission({ key: input.key, resultJson: '{"ok":true}', updatedAt: 20 });
    expect(second.beginSubmission(input)).toEqual({ status: 'replay', resultJson: '{"ok":true}' });

    const failed = submission('client-failed', 'do not resend');
    expect(first.beginSubmission(failed)).toEqual({ status: 'started' });
    first.failSubmission({ key: failed.key, error: 'connection lost', updatedAt: 30 });
    second.close();
    const reopened = openRepository(databasePath);
    expect(reopened.beginSubmission(failed)).toEqual({ status: 'failed', error: 'connection lost' });
  });

  it('lets the recorded owner finish after its lease expires but rejects another worker', () => {
    const repository = openRepository(temporaryDatabase());
    const longTurn = submission('client-long-turn', 'a real model call outlives the lease');
    expect(repository.beginSubmission(longTurn)).toEqual({ status: 'started' });
    expect(repository.claimOutboxSubmission({
      key: longTurn.key,
      workerId: 'live-worker',
      leaseDurationMs: 1000,
      now: 1_000,
    })).not.toBeNull();

    expect(() => repository.completeSubmission({
      key: longTurn.key,
      resultJson: '{"ok":true}',
      updatedAt: 3_000,
      workerId: 'live-worker',
    })).not.toThrow();

    const stolen = submission('client-stolen-lease', 'another worker must fail closed');
    expect(repository.beginSubmission(stolen)).toEqual({ status: 'started' });
    expect(repository.claimOutboxSubmission({
      key: stolen.key,
      workerId: 'worker-a',
      leaseDurationMs: 1000,
      now: 1_000,
    })).not.toBeNull();

    expect(() => repository.completeSubmission({
      key: stolen.key,
      resultJson: '{"ok":true}',
      updatedAt: 3_000,
      workerId: 'worker-b',
    })).toThrow(/lease/i);
  });

  it('lets the owner defer a failed long turn after lease expiry', () => {
    const repository = openRepository(temporaryDatabase());
    const input = submission('client-long-turn-failure', 'provider timeout after the lease');
    expect(repository.beginSubmission(input)).toEqual({ status: 'started' });
    expect(repository.claimOutboxSubmission({
      key: input.key,
      workerId: 'live-worker',
      leaseDurationMs: 1000,
      now: 1_000,
    })).not.toBeNull();

    expect(() => repository.markSubmissionNeedsReconciliation({
      key: input.key,
      workerId: 'live-worker',
      error: 'provider timed out',
      nextAttemptAt: 2_000,
      updatedAt: 3_000,
    })).not.toThrow();
  });

  it('preserves submission identity and merges metadata when transcript mirrors upsert a message', () => {
    const repository = openRepository(temporaryDatabase());
    const direct = channel('org-a', 'session-a');
    repository.upsertChannel(direct);
    repository.upsertMessage({
      ...message(direct, 'message-reserved', 'hello'),
      clientId: 'client-reserved' as ClientId,
      metadata: { elementContext: { selector: '#composer' }, retained: true },
    });

    repository.upsertMessage({
      ...message(direct, 'message-reserved', 'hello mirrored'),
      updatedAt: 200,
      metadata: { sourceSessionId: 'session-a' },
    });

    expect(repository.listMessages({ orgId: direct.orgId, channelId: direct.id })).toMatchObject([{
      id: 'message-reserved',
      clientId: 'client-reserved',
      body: 'hello mirrored',
      createdAt: 100,
      updatedAt: 200,
      metadata: {
        elementContext: { selector: '#composer' },
        retained: true,
        sourceSessionId: 'session-a',
      },
    }]);
  });

  it('supports bounded history pagination and rejects cross-channel or malformed writes', () => {
    const repository = openRepository(temporaryDatabase());
    const direct = channel('org-a', 'session-a');
    repository.upsertChannel(direct);
    for (let index = 0; index < 3; index += 1) {
      repository.upsertMessage({
        ...message(direct, `message-${index}`, `body-${index}`),
        createdAt: 100 + index,
        updatedAt: 100 + index,
      });
    }
    const latest = repository.listMessages({ orgId: direct.orgId, channelId: direct.id, limit: 2 });
    expect(latest.map((item) => item.id)).toEqual(['message-1', 'message-2']);
    const older = repository.listMessages({
      orgId: direct.orgId,
      channelId: direct.id,
      before: { createdAt: 101, id: 'message-1' },
    });
    expect(older.map((item) => item.id)).toEqual(['message-0']);

    expect(() => repository.upsertMessage({
      ...message(direct, 'cross-org', 'bad'),
      orgId: org('org-b'),
    })).toThrow();
    expect(() => repository.upsertChannel({ ...direct, orgId: '' as OrgId })).toThrow(/orgId/);
    expect(() => repository.upsertMessage({
      ...message(direct, 'too-large', 'x'.repeat(2_000_001)),
    })).toThrow(/message.body/);
  });
});

function submission(clientId: string, body: string): ConversationSubmissionStart {
  const direct = channel('org-personal', `session-${clientId}`);
  return {
    key: { orgId: direct.orgId, userId: LOCAL_USER_ID, clientId: clientId as ClientId },
    channel: direct,
    message: {
      ...message(direct, `message-${clientId}`, body),
      clientId: clientId as ClientId,
      author: { type: 'person', id: LOCAL_USER_ID },
      role: 'user',
    },
    fingerprint: JSON.stringify({ body }),
    createdAt: 1_000,
  };
}

function channel(orgId: string, id: string): Channel {
  return {
    id: id as Channel['id'],
    orgId: orgId as OrgId,
    backend: 'local',
    kind: 'dm',
    name: `Channel ${id}`,
    visibility: 'private',
    audienceRoleIds: [],
    memberSessionIds: [id as Channel['memberSessionIds'][number]],
    sessionId: id as Channel['sessionId'],
    dmKey: `u:user-local|a:${id}`,
    createdByUserId: LOCAL_USER_ID,
    createdAt: 100,
    updatedAt: 100,
    metadata: { isPinned: false },
  };
}

function message(direct: Channel, id: string, body: string): Message {
  return {
    id: id as Message['id'],
    orgId: direct.orgId,
    channelId: direct.id,
    author: { type: 'agent', id: 'agent-a' },
    role: 'assistant',
    body,
    createdAt: 100,
    updatedAt: 100,
    metadata: { source: 'test' },
  };
}

function org(value: string): OrgId {
  return value as OrgId;
}

function user(value: string): UserId {
  return value as UserId;
}

function temporaryDatabase(): string {
  return path.join(temporaryDirectory(), 'conversations.sqlite');
}

function temporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-conversations-'));
  temporaryDirectories.push(directory);
  return directory;
}

function openRepository(databasePath: string): SqliteConversationRepository {
  const repository = new SqliteConversationRepository(databasePath);
  repositories.push(repository);
  return repository;
}
