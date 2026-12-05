import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from '@jest/globals';
import type {
  ClientId,
  ConversationId,
  MessageId,
  OrgId,
  SessionId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';

const tempDirs: string[] = [];
const openStores: SqliteGatewayConversationStore[] = [];

afterEach(() => {
  for (const store of openStores.splice(0)) {
    store.close();
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-conv-migration-'));
  tempDirs.push(dir);
  return path.join(dir, 'host-conversations.sqlite');
}

function seedGenuineV1Database(dbPath: string, userVersion: number = 1): void {
  const db = new DatabaseSync(dbPath, { timeout: 5_000, readBigInts: false });
  try {
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE host_channels (
        org_id TEXT NOT NULL,
        id TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        visibility TEXT NOT NULL,
        topic TEXT,
        audience_role_ids_json TEXT NOT NULL,
        dm_key TEXT,
        member_session_ids_json TEXT NOT NULL,
        created_by_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, id)
      ) STRICT;

      CREATE UNIQUE INDEX host_channels_dm_key
        ON host_channels (org_id, dm_key)
        WHERE dm_key IS NOT NULL;

      CREATE TABLE host_members (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        member_type TEXT NOT NULL,
        member_id TEXT NOT NULL,
        role TEXT NOT NULL,
        auto_reply INTEGER,
        joined_at INTEGER NOT NULL,
        left_at INTEGER,
        PRIMARY KEY (org_id, conversation_id, member_type, member_id)
      ) STRICT;

      CREATE TABLE host_submissions (
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('in_flight', 'completed')),
        result_json TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, user_id, client_id)
      ) STRICT;

      CREATE TABLE host_audit (
        id TEXT NOT NULL PRIMARY KEY,
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE host_approvals (
        id TEXT NOT NULL PRIMARY KEY,
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        action TEXT NOT NULL,
        action_payload_json TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        requested_to TEXT NOT NULL,
        status TEXT NOT NULL,
        human_waiting INTEGER NOT NULL,
        expires_at INTEGER,
        created_at INTEGER NOT NULL,
        decided_at INTEGER,
        decided_by TEXT,
        executed_at INTEGER
      ) STRICT;

      CREATE TABLE host_approval_audit (
        id TEXT NOT NULL PRIMARY KEY,
        approval_id TEXT NOT NULL,
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        event TEXT NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;
    `);

    db.prepare(`
      INSERT INTO host_channels (
        org_id, id, kind, name, visibility, topic, audience_role_ids_json,
        dm_key, member_session_ids_json, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      'org-v1',
      'chan-v1',
      'channel',
      'legacy-ops',
      'public',
      'Legacy topic',
      JSON.stringify(['role-ops']),
      null,
      JSON.stringify(['sess-1']),
      'alice',
      1_000,
      1_100,
    );

    db.prepare(`
      INSERT INTO host_members (
        org_id, conversation_id, member_type, member_id, role, auto_reply, joined_at, left_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `).run('org-v1', 'chan-v1', 'user', 'alice', 'owner', 1, 1_000, null);

    db.prepare(`
      INSERT INTO host_submissions (
        org_id, user_id, client_id, fingerprint, state, result_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run('org-v1', 'alice', 'client-v1-completed', 'fp-1', 'completed', JSON.stringify({ messageId: 'm-1' }), 1_200);

    db.prepare(`
      INSERT INTO host_submissions (
        org_id, user_id, client_id, fingerprint, state, result_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run('org-v1', 'alice', 'client-v1-inflight', 'fp-2', 'in_flight', null, 1_250);

    db.prepare(`
      INSERT INTO host_audit (
        id, org_id, conversation_id, actor_user_id, action, detail_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run('audit-v1', 'org-v1', 'chan-v1', 'alice', 'channel.created', JSON.stringify({ name: 'legacy-ops' }), 1_000);

    db.prepare(`
      INSERT INTO host_approvals (
        id, org_id, conversation_id, message_id, action, action_payload_json,
        requested_by, requested_to, status, human_waiting, expires_at,
        created_at, decided_at, decided_by, executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      'apr-v1-pending',
      'org-v1',
      'chan-v1',
      'm-2',
      'shell.exec',
      JSON.stringify({ cmd: 'restart' }),
      'agent-1',
      'alice',
      'pending',
      1,
      null,
      1_300,
      null,
      null,
      null,
    );

    db.prepare(`
      INSERT INTO host_approvals (
        id, org_id, conversation_id, message_id, action, action_payload_json,
        requested_by, requested_to, status, human_waiting, expires_at,
        created_at, decided_at, decided_by, executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      'apr-v1-executed',
      'org-v1',
      'chan-v1',
      'm-3',
      'deploy',
      JSON.stringify({ env: 'staging' }),
      'agent-1',
      'alice',
      'approved',
      0,
      null,
      1_400,
      1_410,
      'alice',
      1_420,
    );

    db.prepare(`
      INSERT INTO host_approval_audit (
        id, approval_id, org_id, conversation_id, actor_user_id, event, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run('aaudit-v1', 'apr-v1-executed', 'org-v1', 'chan-v1', 'alice', 'approval.executed', 1_420);

    db.exec(`PRAGMA user_version = ${userVersion};`);
  } finally {
    db.close();
  }
}

function inspectDatabase(dbPath: string): {
  readonly userVersion: number;
  readonly submissionsCols: string[];
  readonly approvalsCols: string[];
  readonly submissionsSql: string;
  readonly tableNames: readonly string[];
} {
  const db = new DatabaseSync(dbPath, { timeout: 5_000, readBigInts: false });
  try {
    const versionRow = db.prepare('PRAGMA user_version;').get() as { user_version: number } | undefined;
    const submissionsCols = (db.prepare('PRAGMA table_info(host_submissions);').all() as Array<{ name: string }>).map(
      (col) => col.name,
    );
    const approvalsCols = (db.prepare('PRAGMA table_info(host_approvals);').all() as Array<{ name: string }>).map(
      (col) => col.name,
    );
    const sqlRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'host_submissions';")
      .get() as { sql: string } | undefined;
    const tableNames = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name;").all() as Array<{ name: string }>)
      .map((row) => row.name);
    return {
      userVersion: Number(versionRow?.user_version ?? 0),
      submissionsCols,
      approvalsCols,
      submissionsSql: String(sqlRow?.sql ?? ''),
      tableNames,
    };
  } finally {
    db.close();
  }
}

describe('SqliteGatewayConversationStore schema migration (v1 -> v10)', () => {
  it('migrates a genuine v1 database to v10, preserves all v1 rows, and supports new v2/v3 reads/writes', () => {
    const dbPath = createTempDbPath();
    seedGenuineV1Database(dbPath, 1);

    const store = new SqliteGatewayConversationStore(dbPath);
    openStores.push(store);

    const orgId = 'org-v1' as OrgId;
    const convId = 'chan-v1' as ConversationId;
    const userId = 'alice' as UserId;

    // Verify existing v1 data is preserved across all tables.
    const channel = store.getChannel(orgId, convId);
    expect(channel).toMatchObject({
      id: convId,
      orgId,
      backend: 'gateway',
      kind: 'channel',
      name: 'legacy-ops',
      visibility: 'public',
      topic: 'Legacy topic',
      audienceRoleIds: ['role-ops'],
      memberSessionIds: ['sess-1' as SessionId],
      createdByUserId: userId,
      createdAt: 1_000,
      updatedAt: 1_100,
    });

    expect(store.listMembers(orgId, convId)).toHaveLength(1);
    expect(store.listAudit(orgId, convId)).toHaveLength(1);
    expect(store.listApprovalAudit('apr-v1-executed')).toHaveLength(1);

    expect(store.getSubmission(orgId, userId, 'client-v1-completed' as ClientId)).toEqual({
      orgId,
      userId,
      clientId: 'client-v1-completed',
      fingerprint: 'fp-1',
      state: 'completed',
      result: { messageId: 'm-1' },
      updatedAt: 1_200,
    });
    expect(store.getSubmission(orgId, userId, 'client-v1-inflight' as ClientId)).toEqual({
      orgId,
      userId,
      clientId: 'client-v1-inflight',
      fingerprint: 'fp-2',
      state: 'in_flight',
      updatedAt: 1_250,
    });

    const pendingApproval = store.getApproval('apr-v1-pending');
    expect(pendingApproval).toMatchObject({
      id: 'apr-v1-pending',
      status: 'pending',
      humanWaiting: true,
      executionStatus: 'not_started',
      executionError: null,
      executedAt: null,
    });

    const executedApproval = store.getApproval('apr-v1-executed');
    expect(executedApproval).toMatchObject({
      id: 'apr-v1-executed',
      status: 'approved',
      humanWaiting: false,
      executionStatus: 'succeeded',
      executionError: null,
      executedAt: 1_420,
    });

    // Verify v2 writes work on migrated tables (indeterminate state + errorMessage, executionStatus/executionError).
    store.saveSubmission({
      orgId,
      userId,
      clientId: 'client-v1-inflight' as ClientId,
      fingerprint: 'fp-2',
      state: 'indeterminate',
      errorMessage: 'upstream timeout after dispatch',
      updatedAt: 2_000,
    });
    expect(store.getSubmission(orgId, userId, 'client-v1-inflight' as ClientId)).toEqual({
      orgId,
      userId,
      clientId: 'client-v1-inflight',
      fingerprint: 'fp-2',
      state: 'indeterminate',
      errorMessage: 'upstream timeout after dispatch',
      updatedAt: 2_000,
    });

    store.saveSubmission({
      orgId,
      userId,
      clientId: 'client-v2-new' as ClientId,
      fingerprint: 'fp-3',
      state: 'indeterminate',
      errorMessage: 'socket closed mid-flight',
      updatedAt: 2_100,
    });
    expect(store.getSubmission(orgId, userId, 'client-v2-new' as ClientId)?.errorMessage).toBe(
      'socket closed mid-flight',
    );

    store.saveApproval({
      id: 'apr-v1-pending',
      orgId,
      conversationId: convId,
      messageId: 'm-2' as MessageId,
      action: 'shell.exec',
      actionPayload: { cmd: 'restart' },
      requestedBy: 'agent-1',
      requestedTo: userId,
      status: 'approved',
      humanWaiting: false,
      executionStatus: 'failed',
      executionError: 'exit code 1',
      expiresAt: null,
      createdAt: 1_300,
      decidedAt: 2_200,
      decidedBy: userId,
      executedAt: null,
    });
    expect(store.getApproval('apr-v1-pending')).toMatchObject({
      status: 'approved',
      executionStatus: 'failed',
      executionError: 'exit code 1',
    });

    store.saveChannelRead({
      orgId,
      channelId: convId,
      userId,
      lastReadMessageId: 'm-2' as MessageId,
      lastReadAt: 3_000,
      muted: false,
      updatedAt: 3_000,
    });
    store.saveThreadRead({
      orgId,
      channelId: convId,
      threadId: 'm-1' as MessageId,
      userId,
      lastReadMessageId: 'm-2' as MessageId,
      lastReadAt: 3_100,
      updatedAt: 3_100,
    });
    store.savePresence({
      orgId,
      subject: { type: 'person', id: 'alice' },
      status: 'online',
      lastSeenAt: 3_200,
      updatedAt: 3_200,
    });
    expect(store.listChannelReads(orgId, userId)).toHaveLength(1);
    expect(store.listThreadReads(orgId, userId)).toHaveLength(1);
    expect(store.listPresence(orgId)).toHaveLength(1);

    store.close();

    const meta = inspectDatabase(dbPath);
    expect(meta.userVersion).toBe(10);
    expect(meta.submissionsCols).toContain('error_message');
    expect(meta.submissionsSql).toContain("'indeterminate'");
    expect(meta.approvalsCols).toContain('execution_status');
    expect(meta.approvalsCols).toContain('execution_error');
    expect(meta.approvalsCols).toContain('revision');
    expect(meta.tableNames).toEqual(expect.arrayContaining([
      'host_channel_reads',
      'host_thread_reads',
      'host_presence',
      'host_conversation_event_seq',
      'host_conversation_events',
      'host_device_cursors',
      'host_message_index',
      'host_thread_messages',
    ]));

    // Verify reopening a migrated v10 database is idempotent and preserves v2 writes.
    const reopened = new SqliteGatewayConversationStore(dbPath);
    openStores.push(reopened);
    expect(reopened.getSubmission(orgId, userId, 'client-v1-inflight' as ClientId)).toMatchObject({
      state: 'indeterminate',
      errorMessage: 'upstream timeout after dispatch',
    });
    expect(reopened.getApproval('apr-v1-pending')).toMatchObject({
      executionStatus: 'failed',
      executionError: 'exit code 1',
    });
  });

  it('migrates an unversioned legacy database (user_version = 0 with v1 tables) to v10', () => {
    const dbPath = createTempDbPath();
    seedGenuineV1Database(dbPath, 0);

    const store = new SqliteGatewayConversationStore(dbPath);
    openStores.push(store);

    store.saveSubmission({
      orgId: 'org-v1' as OrgId,
      userId: 'alice' as UserId,
      clientId: 'client-v0-migrated' as ClientId,
      fingerprint: 'fp-v0',
      state: 'indeterminate',
      errorMessage: 'migrated from unversioned v1',
      updatedAt: 3_000,
    });
    expect(store.getSubmission('org-v1' as OrgId, 'alice' as UserId, 'client-v0-migrated' as ClientId)).toMatchObject({
      state: 'indeterminate',
      errorMessage: 'migrated from unversioned v1',
    });
    expect(store.getApproval('apr-v1-executed')?.executionStatus).toBe('succeeded');
    store.close();

    expect(inspectDatabase(dbPath).userVersion).toBe(10);
  });

  it('initializes a brand-new database directly at user_version = 10', () => {
    const dbPath = createTempDbPath();
    const store = new SqliteGatewayConversationStore(dbPath);
    openStores.push(store);
    store.close();

    const meta = inspectDatabase(dbPath);
    expect(meta.userVersion).toBe(10);
    expect(meta.submissionsCols).toContain('error_message');
    expect(meta.approvalsCols).toContain('execution_status');
    expect(meta.approvalsCols).toContain('execution_error');
    expect(meta.approvalsCols).toContain('revision');
    expect(meta.tableNames).toEqual(expect.arrayContaining([
      'host_channel_reads',
      'host_thread_reads',
      'host_presence',
      'host_conversation_event_seq',
      'host_conversation_events',
      'host_device_cursors',
      'host_message_index',
      'host_thread_messages',
    ]));
  });

  it('fails fast if opened against a database with an unsupported future user_version', () => {
    const dbPath = createTempDbPath();
    const db = new DatabaseSync(dbPath, { timeout: 5_000, readBigInts: false });
    db.exec('PRAGMA user_version = 99;');
    db.close();

    expect(() => new SqliteGatewayConversationStore(dbPath)).toThrow(/Unsupported.*schema version 99/i);
  });
});
