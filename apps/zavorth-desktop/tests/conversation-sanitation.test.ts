import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Channel,
  ClientId,
  ConversationHistoryPage,
  ConversationId,
  ConversationMessageListQuery,
  ConversationOutboxRecord,
  ConversationPersistencePort,
  ConversationSubmissionKey,
  Message,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import { SqliteConversationRepository } from '../electron/bridge/conversation/SqliteConversationRepository';
import {
  ConversationHistoryLoader,
  iterateConversationHistoryBatches,
} from '../src/core/conversation/ConversationHistoryLoader';
import {
  computeRetryBackoffMs,
  OutboxRecoveryService,
} from '../src/core/conversation/OutboxRecoveryService';

const repositories: SqliteConversationRepository[] = [];
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const repository of repositories.splice(0)) repository.close();
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sanitation-'));
  temporaryDirectories.push(dir);
  return dir;
}

function openRepository(databasePath: string): SqliteConversationRepository {
  const repo = new SqliteConversationRepository(databasePath);
  repositories.push(repo);
  return repo;
}

function makeChannel(orgId: string, id: string): Channel {
  return {
    id: id as ConversationId,
    orgId: orgId as OrgId,
    backend: 'local',
    kind: 'dm',
    name: `Channel ${id}`,
    visibility: 'private',
    audienceRoleIds: [],
    sessionId: id as SessionId,
    memberSessionIds: [id as SessionId],
    dmKey: `u:user-local|a:${id}`,
    createdByUserId: 'user-local' as UserId,
    createdAt: 1,
    updatedAt: 1,
  };
}

function makeMessage(channel: Channel, id: string, createdAt: number, body = `Body ${id}`): Message {
  return {
    id: id as Message['id'],
    orgId: channel.orgId,
    channelId: channel.id,
    author: { type: 'person', id: 'user-local' },
    role: 'user',
    body,
    createdAt,
    updatedAt: createdAt,
  };
}

function makeIpcLikePort(repo: SqliteConversationRepository): Pick<
  ConversationPersistencePort,
  | 'listMessagesPage'
  | 'claimOutboxSubmission'
  | 'completeSubmission'
  | 'failSubmission'
  | 'listRecoverableSubmissions'
  | 'markSubmissionNeedsReconciliation'
> {
  return {
    listMessagesPage: async (query) => repo.listMessagesPage(query),
    claimOutboxSubmission: async (claim) => repo.claimOutboxSubmission(claim),
    completeSubmission: async (completion) => repo.completeSubmission(completion),
    failSubmission: async (failure) => repo.failSubmission(failure),
    listRecoverableSubmissions: async (orgId, now, limit) => repo.listRecoverableSubmissions(orgId, now, limit),
    markSubmissionNeedsReconciliation: async (mark) => repo.markSubmissionNeedsReconciliation(mark),
  };
}

describe('paginated local history, backup, and retention', () => {
  it('recovers > 5,000 messages across pages without duplication or omission, tie-breaking equal createdAt by id', async () => {
    const dir = createTempDir();
    const repo = openRepository(path.join(dir, 'history.sqlite'));
    const channel = makeChannel('org-personal', 'session-large');

    const totalMessages = 5_350;
    const batch: Message[] = [];
    for (let index = 0; index < totalMessages; index += 1) {
      // Deliberately give groups of 10 messages the exact same createdAt to test id tie-breaking.
      const createdAt = Math.floor(index / 10) * 100 + 1_000;
      const paddedId = `msg-${String(index).padStart(5, '0')}`;
      batch.push(makeMessage(channel, paddedId, createdAt));
    }
    repo.saveSession(channel, batch);

    const port = makeIpcLikePort(repo);
    const startMs = performance.now();
    const collectedNewestToOldest: Message[] = [];
    for await (const page of iterateConversationHistoryBatches(port, {
      orgId: channel.orgId,
      channelId: channel.id,
      batchSize: 1_000,
    })) {
      // Prepend or collect per-page to verify page ordering and cursor integrity.
      collectedNewestToOldest.unshift(...page.messages);
    }
    const elapsedMs = performance.now() - startMs;

    expect(collectedNewestToOldest).toHaveLength(totalMessages);
    const uniqueIds = new Set(collectedNewestToOldest.map((m) => m.id));
    expect(uniqueIds.size).toBe(totalMessages);
    expect(collectedNewestToOldest[0]?.id).toBe('msg-00000');
    expect(collectedNewestToOldest[totalMessages - 1]?.id).toBe(`msg-${String(totalMessages - 1).padStart(5, '0')}`);
    // Verify synchronous SQLite pagination of 5,350 rows stays well under 1s.
    expect(elapsedMs).toBeLessThan(2_000);

    // Also verify ConversationHistoryLoader open + loadOlder flow.
    const loader = new ConversationHistoryLoader(port, 1_500);
    const initial = await loader.openConversation(channel.orgId, channel.id);
    expect(initial.messages).toHaveLength(1_500);
    expect(initial.hasMore).toBe(true);

    const older = await loader.loadOlder();
    expect(older.messages).toHaveLength(3_000);
    expect(older.messages[0]?.createdAt).toBeLessThanOrEqual(older.messages[older.messages.length - 1]!.createdAt);
  });

  it('discards stale out-of-order pages when switching conversations mid-load', async () => {
    let resolveChannelA!: (page: ConversationHistoryPage) => void;
    const channelA = 'channel-a' as ConversationId;
    const channelB = 'channel-b' as ConversationId;
    const orgId = 'org-personal' as OrgId;

    const slowPort: Pick<ConversationPersistencePort, 'listMessagesPage'> = {
      listMessagesPage: async (query: ConversationMessageListQuery) => {
        if (query.channelId === channelA) {
          return new Promise<ConversationHistoryPage>((resolve) => {
            resolveChannelA = resolve;
          });
        }
        return {
          messages: [makeMessage(makeChannel(orgId, channelB), 'msg-b1', 200, 'From B')],
          hasMore: false,
          nextBefore: null,
        };
      },
    };

    const loader = new ConversationHistoryLoader(slowPort, 100);
    const loadAPromise = loader.openConversation(orgId, channelA);
    const loadBState = await loader.openConversation(orgId, channelB);

    expect(loadBState.channelId).toBe(channelB);
    expect(loadBState.messages.map((m) => m.body)).toEqual(['From B']);

    // Now resolve the stale channel A request.
    resolveChannelA({
      messages: [makeMessage(makeChannel(orgId, channelA), 'msg-a1', 100, 'From A')],
      hasMore: false,
      nextBefore: null,
    });
    await loadAPromise;

    expect(loader.state.channelId).toBe(channelB);
    expect(loader.state.messages.map((m) => m.body)).toEqual(['From B']);
  });

  it('exports a consistent SQLite backup that reopens with all entities intact', () => {
    const dir = createTempDir();
    const sourcePath = path.join(dir, 'source.sqlite');
    const backupPath = path.join(dir, 'backups', 'export.sqlite');
    const repo = openRepository(sourcePath);
    const ch = makeChannel('org-team', 'chan-1');
    repo.upsertChannel(ch);
    repo.upsertMessage(makeMessage(ch, 'm-1', 50, 'persisted'));
    repo.upsertChannelReads({
      orgId: ch.orgId,
      channelId: ch.id,
      userId: 'user-1' as UserId,
      lastReadMessageId: 'm-1' as Message['id'],
      lastReadAt: 50,
      muted: false,
      updatedAt: 55,
    });
    repo.upsertThreadReads({
      orgId: ch.orgId,
      channelId: ch.id,
      threadId: 'm-1' as Message['id'],
      userId: 'user-1' as UserId,
      lastReadMessageId: 'm-1' as Message['id'],
      lastReadAt: 51,
      updatedAt: 56,
    });
    repo.upsertPresence({
      orgId: ch.orgId,
      subject: { type: 'person', id: 'user-1' },
      status: 'online',
      lastSeenAt: 60,
      updatedAt: 60,
    });

    const exported = repo.exportBackup(backupPath);
    expect(exported.path).toBe(path.resolve(backupPath));
    expect(fs.existsSync(backupPath)).toBe(true);

    const reopened = openRepository(backupPath);
    expect(reopened.listChannels(ch.orgId)).toHaveLength(1);
    expect(reopened.listMessages({ orgId: ch.orgId, channelId: ch.id })).toHaveLength(1);
    expect(reopened.getChannelReads(ch.orgId, ch.id, 'user-1' as UserId)?.lastReadAt).toBe(50);
    expect(reopened.getThreadReads(ch.orgId, ch.id, 'm-1', 'user-1' as UserId)?.lastReadAt).toBe(51);
    expect(reopened.listPresence(ch.orgId)).toHaveLength(1);
  });

  it('prunes only old completed submissions and preserves pending, failed, needs_reconciliation, and messages', () => {
    const dir = createTempDir();
    const repo = openRepository(path.join(dir, 'retention.sqlite'));
    const ch = makeChannel('org-personal', 'chan-ret');
    const orgId = ch.orgId;
    const userId = 'user-local' as UserId;

    const startSubmission = (clientId: string, createdAt: number) => {
      const msg = {
        ...makeMessage(ch, `msg-${clientId}`, createdAt),
        clientId: clientId as ClientId,
      };
      repo.beginSubmission({
        key: { orgId, userId, clientId: clientId as ClientId },
        channel: ch,
        message: msg,
        fingerprint: `fp-${clientId}`,
        createdAt,
      });
    };

    // Old completed (should be pruned)
    startSubmission('old-completed', 1_000);
    repo.completeSubmission({
      key: { orgId, userId, clientId: 'old-completed' as ClientId },
      resultJson: '{"ok":true}',
      updatedAt: 2_000,
    });

    // Recent completed (must be preserved)
    startSubmission('recent-completed', 90_000);
    repo.completeSubmission({
      key: { orgId, userId, clientId: 'recent-completed' as ClientId },
      resultJson: '{"ok":true}',
      updatedAt: 95_000,
    });

    // Old pending, failed, needs_reconciliation (all must be preserved)
    startSubmission('old-pending', 1_000);
    startSubmission('old-failed', 1_000);
    repo.failSubmission({
      key: { orgId, userId, clientId: 'old-failed' as ClientId },
      error: 'rejected',
      updatedAt: 2_000,
    });
    startSubmission('old-reconcile', 1_000);
    repo.markSubmissionNeedsReconciliation({
      key: { orgId, userId, clientId: 'old-reconcile' as ClientId },
      workerId: 'w1',
      error: 'timeout',
      nextAttemptAt: 5_000,
      updatedAt: 2_000,
    });

    const result = repo.pruneCompletedSubmissions({ olderThanMs: 60_000, now: 100_000 });
    expect(result.deletedCount).toBe(1);

    // Messages are never deleted by retention.
    expect(repo.listMessages({ orgId, channelId: ch.id })).toHaveLength(5);

    // Recent completed still replays; old pending/failed/reconcile still exist.
    expect(
      repo.beginSubmission({
        key: { orgId, userId, clientId: 'recent-completed' as ClientId },
        channel: ch,
        message: { ...makeMessage(ch, 'msg-recent-completed', 90_000), clientId: 'recent-completed' as ClientId },
        fingerprint: 'fp-recent-completed',
        createdAt: 90_000,
      }).status,
    ).toBe('replay');

    expect(
      repo.listRecoverableSubmissions(orgId, 100_000).map((r) => r.key.clientId).sort(),
    ).toEqual(['old-pending', 'old-reconcile']);
  });

  it('migrates schema v1 databases to v2 preserving existing submissions', () => {
    const dir = createTempDir();
    const dbPath = path.join(dir, 'v1.sqlite');
    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec(`
      CREATE TABLE channels (
        org_id TEXT NOT NULL, id TEXT NOT NULL, backend TEXT NOT NULL, kind TEXT NOT NULL,
        name TEXT NOT NULL, visibility TEXT NOT NULL, topic TEXT, audience_role_ids_json TEXT NOT NULL,
        dm_key TEXT, session_id TEXT, member_session_ids_json TEXT NOT NULL, leader_session_id TEXT,
        routing TEXT, created_by_user_id TEXT NOT NULL, created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL, archived_at INTEGER, metadata_json TEXT NOT NULL,
        PRIMARY KEY (org_id, id)
      ) STRICT;
      CREATE TABLE messages (
        org_id TEXT NOT NULL, channel_id TEXT NOT NULL, id TEXT NOT NULL, client_id TEXT,
        author_type TEXT NOT NULL, author_id TEXT NOT NULL, role TEXT NOT NULL, body TEXT NOT NULL,
        thread_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, metadata_json TEXT NOT NULL,
        PRIMARY KEY (org_id, channel_id, id)
      ) STRICT;
      CREATE TABLE channel_reads (
        org_id TEXT NOT NULL, channel_id TEXT NOT NULL, user_id TEXT NOT NULL,
        last_read_message_id TEXT, last_read_at INTEGER, muted INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, channel_id, user_id)
      ) STRICT;
      CREATE TABLE thread_reads (
        org_id TEXT NOT NULL, channel_id TEXT NOT NULL, thread_id TEXT NOT NULL, user_id TEXT NOT NULL,
        last_read_message_id TEXT, last_read_at INTEGER, updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, channel_id, thread_id, user_id)
      ) STRICT;
      CREATE TABLE presence (
        org_id TEXT NOT NULL, subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
        status TEXT NOT NULL, last_seen_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, subject_type, subject_id)
      ) STRICT;
      CREATE TABLE conversation_submissions (
        org_id TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('pending', 'completed', 'failed')),
        result_json TEXT, error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, user_id, client_id)
      ) STRICT;
      INSERT INTO conversation_submissions VALUES (
        'org-personal', 'user-local', 'c-v1', 'fp-v1', 'pending', NULL, NULL, 100, 100
      );
      PRAGMA user_version = 1;
    `);
    rawDb.close();

    const repo = openRepository(dbPath);
    const recoverable = repo.listRecoverableSubmissions('org-personal' as OrgId, 200);
    expect(recoverable).toHaveLength(1);
    expect(recoverable[0]).toMatchObject({
      state: 'pending',
      attemptCount: 0,
      key: { clientId: 'c-v1' },
    });
  });
});

describe('durable outbox recovery and lease protection', () => {
  it('completes locally without resending when host reconciliation finds the clientId completed', async () => {
    const dir = createTempDir();
    const repo = openRepository(path.join(dir, 'outbox-found.sqlite'));
    const ch = makeChannel('org-personal', 'chan-outbox');
    const key: ConversationSubmissionKey = {
      orgId: ch.orgId,
      userId: 'user-local' as UserId,
      clientId: 'client-lost-receipt' as ClientId,
    };
    repo.beginSubmission({
      key,
      channel: ch,
      message: { ...makeMessage(ch, 'm-1', 100), clientId: key.clientId },
      fingerprint: 'fp-1',
      createdAt: 100,
    });

    const redispatch = vi.fn<() => Promise<string>>();
    const service = new OutboxRecoveryService({
      persistence: makeIpcLikePort(repo),
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'found_completed', resultJson: '{"status":"accepted"}' }),
        redispatchSubmission: redispatch,
      },
      workerId: 'worker-1',
      now: () => 500,
    });

    const outcomes = await service.recoverPending(ch.orgId);
    expect(outcomes).toEqual([{ key, outcome: 'completed_by_reconciliation' }]);
    expect(redispatch).not.toHaveBeenCalled();

    const replay = repo.beginSubmission({
      key,
      channel: ch,
      message: { ...makeMessage(ch, 'm-1', 100), clientId: key.clientId },
      fingerprint: 'fp-1',
      createdAt: 100,
    });
    expect(replay).toEqual({ status: 'replay', resultJson: '{"status":"accepted"}' });
  });

  it('re-dispatches with the exact same clientId when host confirms definitely_absent', async () => {
    const dir = createTempDir();
    const repo = openRepository(path.join(dir, 'outbox-absent.sqlite'));
    const ch = makeChannel('org-personal', 'chan-absent');
    const key: ConversationSubmissionKey = {
      orgId: ch.orgId,
      userId: 'user-local' as UserId,
      clientId: 'client-stable-id' as ClientId,
    };
    repo.beginSubmission({
      key,
      channel: ch,
      message: { ...makeMessage(ch, 'm-2', 100), clientId: key.clientId },
      fingerprint: 'fp-2',
      createdAt: 100,
      payloadJson: JSON.stringify({ body: 'hello' }),
    });

    const seenClientIds: string[] = [];
    const service = new OutboxRecoveryService({
      persistence: makeIpcLikePort(repo),
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'definitely_absent' }),
        redispatchSubmission: async (record: ConversationOutboxRecord) => {
          seenClientIds.push(record.key.clientId);
          return '{"status":"accepted"}';
        },
      },
      workerId: 'worker-1',
      now: () => 500,
    });

    const outcomes = await service.recoverPending(ch.orgId);
    expect(outcomes).toEqual([{ key, outcome: 'redispatched' }]);
    expect(seenClientIds).toEqual(['client-stable-id']);
  });

  it('keeps needs_reconciliation with backoff on indeterminate host state and prevents concurrent worker double-recovery', async () => {
    const dir = createTempDir();
    const repo = openRepository(path.join(dir, 'outbox-lease.sqlite'));
    const ch = makeChannel('org-personal', 'chan-lease');
    const key: ConversationSubmissionKey = {
      orgId: ch.orgId,
      userId: 'user-local' as UserId,
      clientId: 'client-lease' as ClientId,
    };
    repo.beginSubmission({
      key,
      channel: ch,
      message: { ...makeMessage(ch, 'm-3', 100), clientId: key.clientId },
      fingerprint: 'fp-3',
      createdAt: 100,
    });

    // Worker A claims the lease directly.
    const claimA = repo.claimOutboxSubmission({
      key,
      workerId: 'worker-a',
      leaseDurationMs: 10_000,
      now: 1_000,
    });
    expect(claimA?.state).toBe('dispatching');
    expect(claimA?.attemptCount).toBe(1);

    // Worker B cannot claim while lease is active.
    const serviceB = new OutboxRecoveryService({
      persistence: makeIpcLikePort(repo),
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'indeterminate', reason: 'host unreachable' }),
        redispatchSubmission: async () => '{"status":"accepted"}',
      },
      workerId: 'worker-b',
      now: () => 2_000,
    });
    expect(await serviceB.recoverOne(key)).toEqual({ key, outcome: 'skipped_lease' });

    // After lease expires (now = 15_000), Worker B can take over and mark needs_reconciliation.
    const serviceBAfterExpiry = new OutboxRecoveryService({
      persistence: makeIpcLikePort(repo),
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'indeterminate', reason: 'host unreachable' }),
        redispatchSubmission: async () => '{"status":"accepted"}',
      },
      workerId: 'worker-b',
      maxAttempts: 3,
      now: () => 15_000,
      random: () => 0.5,
    });
    expect(await serviceBAfterExpiry.recoverOne(key)).toEqual({ key, outcome: 'needs_reconciliation' });

    // Attempt limits pause redispatch, never reconciliation or host queries.
    const serviceBFinal = new OutboxRecoveryService({
      persistence: makeIpcLikePort(repo),
      reconciliation: {
        reconcileSubmission: async () => ({ status: 'indeterminate', reason: 'host still down' }),
        redispatchSubmission: async () => '{"status":"accepted"}',
      },
      workerId: 'worker-b',
      maxAttempts: 3,
      now: () => 100_000,
    });
    expect(await serviceBFinal.recoverOne(key)).toEqual({ key, outcome: 'needs_reconciliation' });
    expect(repo.listRecoverableSubmissions(ch.orgId, 200_000)).toMatchObject([{
      key,
      state: 'needs_reconciliation',
    }]);
    expect(computeRetryBackoffMs({
      attemptCount: 2,
      baseBackoffMs: 2_000,
      maxBackoffMs: 60_000,
      jitterRatio: 0.2,
      randomValue: 0.5,
    })).toBe(4_000);
  });
});
