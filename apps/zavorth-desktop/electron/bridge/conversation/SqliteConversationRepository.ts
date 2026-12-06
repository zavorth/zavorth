import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  Channel,
  ChannelReads,
  ClientId,
  ConversationBackupResult,
  ConversationHistoryPage,
  ConversationId,
  ConversationMessageListQuery,
  ConversationOutboxRecord,
  ConversationRetentionQuery,
  ConversationRetentionResult,
  ConversationSubmissionBegin,
  ConversationSubmissionCompletion,
  ConversationSubmissionFailure,
  ConversationSubmissionKey,
  ConversationSubmissionStart,
  ConversationSubmissionState,
  Message,
  OrgId,
  OutboxLeaseClaim,
  OutboxReconciliationMark,
  Presence,
  ThreadReads,
  UserId,
} from '@zavorth/gateway-client-core';
import { inConversationTransaction, openConversationDatabase } from './ConversationDatabase.js';
import {
  parseBackupDestination,
  parseChannel,
  parseChannelReads,
  parseMessage,
  parseMessageListQuery,
  parseOutboxLeaseClaim,
  parseOutboxReconciliationMark,
  parsePresence,
  parseRecoverableLimit,
  parseRetentionQuery,
  parseSubmissionCompletion,
  parseSubmissionFailure,
  parseSubmissionStart,
  parseThreadReads,
  requiredString,
} from './ConversationValidation.js';

type Row = Record<string, unknown>;

export class SqliteConversationRepository {
  readonly databasePath: string;
  readonly #database: DatabaseSync;
  #closed = false;

  constructor(databasePath: string) {
    this.databasePath = databasePath;
    this.#database = openConversationDatabase(databasePath);
  }

  close(): void {
    if (this.#closed) return;
    this.#database.close();
    this.#closed = true;
  }

  upsertChannel(value: Channel): void {
    const channel = parseChannel(value);
    this.#writeChannel(channel, true);
  }

  upsertChannels(values: readonly Channel[]): void {
    const channels = values.map((value) => parseChannel(value));
    inConversationTransaction(this.#database, () => {
      for (const channel of channels) this.#writeChannel(channel, true);
    });
  }

  saveSession(channelValue: Channel, messageValues: readonly Message[]): void {
    const channel = parseChannel(channelValue);
    const messages = messageValues.map((value) => parseMessage(value));
    if (messages.some((message) => message.orgId !== channel.orgId || message.channelId !== channel.id)) {
      throw new Error('Every saved session message must belong to its channel and organization.');
    }
    inConversationTransaction(this.#database, () => {
      this.#writeChannel(channel, true);
      this.#database.prepare('DELETE FROM messages WHERE org_id = ? AND channel_id = ?;')
        .run(channel.orgId, channel.id);
      for (const message of messages) this.#writeMessage(message);
    });
  }

  listChannels(value: OrgId): readonly Channel[] {
    const orgId = requiredString(value, 'orgId');
    const rows = this.#database.prepare(
      'SELECT * FROM channels WHERE org_id = ? ORDER BY updated_at DESC, id ASC;',
    ).all(orgId) as unknown as Row[];
    return rows.map(channelFromRow);
  }

  upsertMessage(value: Message): void {
    const message = parseMessage(value);
    this.#writeMessage(message);
  }

  listMessages(value: ConversationMessageListQuery): readonly Message[] {
    return this.listMessagesPage(value).messages;
  }

  listMessagesPage(value: ConversationMessageListQuery): ConversationHistoryPage {
    const query = parseMessageListQuery(value);
    const limit = query.limit ?? 1_000;
    const parameters: Array<string | number> = [query.orgId, query.channelId];
    const before = query.before
      ? 'AND (created_at < ? OR (created_at = ? AND id < ?))'
      : '';
    if (query.before) {
      parameters.push(query.before.createdAt, query.before.createdAt, query.before.id);
    }
    parameters.push(limit + 1);
    const rows = this.#database.prepare(`
      SELECT * FROM messages
      WHERE org_id = ? AND channel_id = ? ${before}
      ORDER BY created_at DESC, id DESC
      LIMIT ?;
    `).all(...parameters) as unknown as Row[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const messages = pageRows.reverse().map(messageFromRow);
    const oldest = messages[0];
    return {
      messages,
      hasMore,
      nextBefore: hasMore && oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null,
    };
  }

  exportBackup(destinationPath: string): ConversationBackupResult {
    const targetPath = parseBackupDestination(destinationPath);
    if (this.databasePath !== ':memory:' && path.resolve(this.databasePath) === targetPath) {
      throw new Error('Backup destination must be distinct from the active database path.');
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (fs.existsSync(targetPath)) {
      throw new Error('Backup destination already exists.');
    }
    this.#database.prepare('VACUUM INTO ?;').run(targetPath);
    return { path: targetPath, exportedAt: Date.now() };
  }

  pruneCompletedSubmissions(value: ConversationRetentionQuery): ConversationRetentionResult {
    const query = parseRetentionQuery(value);
    const now = query.now ?? Date.now();
    const cutoff = Math.max(0, now - query.olderThanMs);
    const result = this.#database.prepare(
      "DELETE FROM conversation_submissions WHERE state = 'completed' AND updated_at < ?;",
    ).run(cutoff);
    return { deletedCount: Number(result.changes) };
  }

  upsertChannelReads(value: ChannelReads): void {
    const reads = parseChannelReads(value);
    this.#database.prepare(`
      INSERT INTO channel_reads (
        org_id, channel_id, user_id, last_read_message_id, last_read_at, muted, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, channel_id, user_id) DO UPDATE SET
        last_read_message_id = excluded.last_read_message_id,
        last_read_at = excluded.last_read_at,
        muted = excluded.muted,
        updated_at = excluded.updated_at;
    `).run(
      reads.orgId,
      reads.channelId,
      reads.userId,
      reads.lastReadMessageId,
      reads.lastReadAt,
      reads.muted ? 1 : 0,
      reads.updatedAt,
    );
  }

  getChannelReads(orgId: OrgId, channelId: ConversationId, userId: UserId): ChannelReads | null {
    const row = this.#database.prepare(
      'SELECT * FROM channel_reads WHERE org_id = ? AND channel_id = ? AND user_id = ?;',
    ).get(orgId, channelId, userId) as unknown as Row | undefined;
    return row ? channelReadsFromRow(row) : null;
  }

  upsertThreadReads(value: ThreadReads): void {
    const reads = parseThreadReads(value);
    this.#database.prepare(`
      INSERT INTO thread_reads (
        org_id, channel_id, thread_id, user_id, last_read_message_id, last_read_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, channel_id, thread_id, user_id) DO UPDATE SET
        last_read_message_id = excluded.last_read_message_id,
        last_read_at = excluded.last_read_at,
        updated_at = excluded.updated_at;
    `).run(
      reads.orgId,
      reads.channelId,
      reads.threadId,
      reads.userId,
      reads.lastReadMessageId,
      reads.lastReadAt,
      reads.updatedAt,
    );
  }

  getThreadReads(
    orgId: OrgId,
    channelId: ConversationId,
    threadId: string,
    userId: UserId,
  ): ThreadReads | null {
    const row = this.#database.prepare(`
      SELECT * FROM thread_reads WHERE org_id = ? AND channel_id = ? AND thread_id = ? AND user_id = ?;
    `).get(orgId, channelId, threadId, userId) as unknown as Row | undefined;
    return row ? threadReadsFromRow(row) : null;
  }

  upsertPresence(value: Presence): void {
    const presence = parsePresence(value);
    this.#database.prepare(`
      INSERT INTO presence (
        org_id, subject_type, subject_id, status, last_seen_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, subject_type, subject_id) DO UPDATE SET
        status = excluded.status,
        last_seen_at = excluded.last_seen_at,
        updated_at = excluded.updated_at;
    `).run(
      presence.orgId,
      presence.subject.type,
      presence.subject.id,
      presence.status,
      presence.lastSeenAt,
      presence.updatedAt,
    );
  }

  listPresence(value: OrgId): readonly Presence[] {
    const orgId = requiredString(value, 'orgId');
    const rows = this.#database.prepare(
      'SELECT * FROM presence WHERE org_id = ? ORDER BY subject_type, subject_id;',
    ).all(orgId) as unknown as Row[];
    return rows.map((row) => parsePresence({
      orgId: row.org_id,
      subject: { type: row.subject_type, id: row.subject_id },
      status: row.status,
      lastSeenAt: row.last_seen_at,
      updatedAt: row.updated_at,
    }));
  }

  deleteChannel(orgId: OrgId, channelId: ConversationId): boolean {
    const result = this.#database.prepare(
      'DELETE FROM channels WHERE org_id = ? AND id = ?;',
    ).run(orgId, channelId);
    return result.changes > 0;
  }

  beginSubmission(value: ConversationSubmissionStart): ConversationSubmissionBegin {
    const input = parseSubmissionStart(value);
    return inConversationTransaction(this.#database, () => {
      const existing = this.#submission(input.key);
      if (existing) {
        if (existing.fingerprint !== input.fingerprint) return { status: 'conflict' };
        if (existing.state === 'completed') {
          if (existing.result_json === null) throw new Error('A completed submission has no receipt.');
          return { status: 'replay', resultJson: String(existing.result_json) };
        }
        if (existing.state === 'failed' || existing.state === 'needs_reconciliation') {
          return { status: 'failed', error: String(existing.error ?? 'The previous delivery failed.') };
        }
        return { status: 'pending' };
      }
      this.#writeChannel(input.channel, false);
      this.#writeMessage(input.message);
      this.#database.prepare(`
        INSERT INTO conversation_submissions (
          org_id, user_id, client_id, fingerprint, state, attempt_count,
          payload_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?);
      `).run(
        input.key.orgId,
        input.key.userId,
        input.key.clientId,
        input.fingerprint,
        input.payloadJson ?? null,
        input.createdAt,
        input.createdAt,
      );
      return { status: 'started' };
    });
  }

  completeSubmission(value: ConversationSubmissionCompletion): void {
    const input = parseSubmissionCompletion(value);
    inConversationTransaction(this.#database, () => {
      const existing = this.#submission(input.key);
      if (!existing) throw new Error('Cannot complete an unknown conversation submission.');
      if (existing.state === 'completed' && existing.result_json === input.resultJson) return;
      if (
        existing.state !== 'pending'
        && existing.state !== 'dispatching'
        && existing.state !== 'needs_reconciliation'
      ) {
        throw new Error('Only an unresolved conversation submission can complete.');
      }
      if (
        existing.state === 'dispatching'
        && existing.lease_owner !== null
        && existing.lease_expires_at !== null
        && Number(existing.lease_expires_at) > input.updatedAt
        && existing.lease_owner !== input.workerId
      ) {
        throw new Error('Submission lease is held by another recovery worker.');
      }
      assertSubmissionOwnership(existing, input.workerId);
      this.#database.prepare(`
        UPDATE conversation_submissions
        SET state = 'completed',
            result_json = ?,
            error = NULL,
            lease_owner = NULL,
            lease_expires_at = NULL,
            next_attempt_at = NULL,
            updated_at = ?
        WHERE org_id = ? AND user_id = ? AND client_id = ?;
      `).run(
        input.resultJson,
        input.updatedAt,
        input.key.orgId,
        input.key.userId,
        input.key.clientId,
      );
    });
  }

  failSubmission(value: ConversationSubmissionFailure): void {
    const input = parseSubmissionFailure(value);
    inConversationTransaction(this.#database, () => {
      const existing = this.#submission(input.key);
      if (!existing) {
        throw new Error('Cannot fail an unknown conversation submission.');
      }
      if (existing.state === 'completed' || existing.state === 'failed') return;
      if (
        existing.state === 'dispatching'
        && existing.lease_owner !== null
        && existing.lease_expires_at !== null
        && Number(existing.lease_expires_at) > input.updatedAt
        && existing.lease_owner !== input.workerId
      ) {
        throw new Error('Submission lease is held by another recovery worker.');
      }
      assertSubmissionOwnership(existing, input.workerId);
      this.#database.prepare(`
        UPDATE conversation_submissions
        SET state = 'failed',
            error = ?,
            lease_owner = NULL,
            lease_expires_at = NULL,
            next_attempt_at = NULL,
            updated_at = ?
        WHERE org_id = ? AND user_id = ? AND client_id = ?;
      `).run(
        input.error,
        input.updatedAt,
        input.key.orgId,
        input.key.userId,
        input.key.clientId,
      );
    });
  }

  claimOutboxSubmission(value: OutboxLeaseClaim): ConversationOutboxRecord | null {
    const input = parseOutboxLeaseClaim(value);
    return inConversationTransaction(this.#database, () => {
      const existing = this.#submission(input.key);
      if (!existing) return null;
      const state = String(existing.state);
      const leaseExpired = existing.lease_expires_at === null || Number(existing.lease_expires_at) <= input.now;
      const retryReady = existing.next_attempt_at === null || Number(existing.next_attempt_at) <= input.now;
      const claimable = (state === 'pending' && leaseExpired)
        || (state === 'needs_reconciliation' && leaseExpired && retryReady)
        || (state === 'dispatching' && existing.lease_expires_at !== null && Number(existing.lease_expires_at) <= input.now);
      if (!claimable) return null;
      const leaseExpiresAt = input.now + input.leaseDurationMs;
      this.#database.prepare(`
        UPDATE conversation_submissions
        SET state = 'dispatching',
            attempt_count = attempt_count + 1,
            lease_owner = ?,
            lease_expires_at = ?,
            updated_at = ?
        WHERE org_id = ? AND user_id = ? AND client_id = ?;
      `).run(
        input.workerId,
        leaseExpiresAt,
        input.now,
        input.key.orgId,
        input.key.userId,
        input.key.clientId,
      );
      const updated = this.#submission(input.key);
      return updated ? outboxRecordFromRow(updated) : null;
    });
  }

  markSubmissionNeedsReconciliation(value: OutboxReconciliationMark): void {
    const input = parseOutboxReconciliationMark(value);
    inConversationTransaction(this.#database, () => {
      const existing = this.#submission(input.key);
      if (!existing) throw new Error('Cannot mark an unknown conversation submission for reconciliation.');
      if (existing.state === 'completed' || existing.state === 'failed') return;
      if (
        existing.state === 'dispatching'
        && existing.lease_owner !== null
        && existing.lease_expires_at !== null
        && Number(existing.lease_expires_at) > input.updatedAt
        && existing.lease_owner !== input.workerId
      ) {
        throw new Error('Submission lease is held by another recovery worker.');
      }
      if (existing.state === 'dispatching') {
        assertSubmissionOwnership(existing, input.workerId);
      }
      this.#database.prepare(`
        UPDATE conversation_submissions
        SET state = 'needs_reconciliation',
            error = ?,
            next_attempt_at = ?,
            lease_owner = NULL,
            lease_expires_at = NULL,
            updated_at = ?
        WHERE org_id = ? AND user_id = ? AND client_id = ?;
      `).run(
        input.error,
        input.nextAttemptAt,
        input.updatedAt,
        input.key.orgId,
        input.key.userId,
        input.key.clientId,
      );
    });
  }

  listRecoverableSubmissions(value: OrgId, now: number, limitValue?: number): readonly ConversationOutboxRecord[] {
    const orgId = requiredString(value, 'orgId');
    const limit = parseRecoverableLimit(limitValue);
    const rows = this.#database.prepare(`
      SELECT * FROM conversation_submissions
      WHERE org_id = ?
        AND (
          (state = 'pending' AND (lease_expires_at IS NULL OR lease_expires_at <= ?))
          OR (state = 'needs_reconciliation'
              AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
              AND (lease_expires_at IS NULL OR lease_expires_at <= ?))
          OR (state = 'dispatching' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?)
        )
      ORDER BY created_at ASC, client_id ASC
      LIMIT ?;
    `).all(orgId, now, now, now, now, limit) as unknown as Row[];
    return rows.map(outboxRecordFromRow);
  }

  #submission(key: ConversationSubmissionKey): Row | undefined {
    return this.#database.prepare(`
      SELECT * FROM conversation_submissions WHERE org_id = ? AND user_id = ? AND client_id = ?;
    `).get(key.orgId, key.userId, key.clientId) as unknown as Row | undefined;
  }

  #writeChannel(channel: Channel, update: boolean): void {
    const conflict = update
      ? `DO UPDATE SET
          backend = excluded.backend,
          kind = excluded.kind,
          name = excluded.name,
          visibility = excluded.visibility,
          topic = excluded.topic,
          audience_role_ids_json = excluded.audience_role_ids_json,
          dm_key = excluded.dm_key,
          session_id = excluded.session_id,
          member_session_ids_json = excluded.member_session_ids_json,
          leader_session_id = excluded.leader_session_id,
          routing = excluded.routing,
          created_by_user_id = excluded.created_by_user_id,
          updated_at = excluded.updated_at,
          archived_at = excluded.archived_at,
          metadata_json = excluded.metadata_json`
      : 'DO NOTHING';
    this.#database.prepare(`
      INSERT INTO channels (
        org_id, id, backend, kind, name, visibility, topic, audience_role_ids_json, dm_key,
        session_id, member_session_ids_json, leader_session_id, routing, created_by_user_id,
        created_at, updated_at, archived_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, id) ${conflict};
    `).run(
      channel.orgId,
      channel.id,
      channel.backend,
      channel.kind,
      channel.name,
      channel.visibility,
      channel.topic ?? null,
      JSON.stringify(channel.audienceRoleIds),
      channel.dmKey ?? null,
      channel.sessionId ?? null,
      JSON.stringify(channel.memberSessionIds),
      channel.leaderSessionId ?? null,
      channel.routing ?? null,
      channel.createdByUserId,
      channel.createdAt,
      channel.updatedAt,
      channel.archivedAt ?? null,
      JSON.stringify(channel.metadata ?? {}),
    );
  }

  #writeMessage(message: Message): void {
    this.#database.prepare(`
      INSERT INTO messages (
        org_id, channel_id, id, client_id, author_type, author_id, role, body, thread_id,
        created_at, updated_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, channel_id, id) DO UPDATE SET
        client_id = COALESCE(excluded.client_id, messages.client_id),
        author_type = excluded.author_type,
        author_id = excluded.author_id,
        role = excluded.role,
        body = excluded.body,
        thread_id = excluded.thread_id,
        updated_at = excluded.updated_at,
        metadata_json = json_patch(messages.metadata_json, excluded.metadata_json);
    `).run(
      message.orgId,
      message.channelId,
      message.id,
      message.clientId ?? null,
      message.author.type,
      message.author.id,
      message.role,
      message.body,
      message.threadId ?? null,
      message.createdAt,
      message.updatedAt,
      JSON.stringify(message.metadata ?? {}),
    );
  }
}

function assertSubmissionOwnership(row: Row, workerId: string | undefined): void {
  if (workerId === undefined) return;
  // A live model turn can outlast the lease. Expiry must only make the claim
  // available to another worker; it must not stop the recorded owner from
  // persisting the result it already delivered. If another worker claimed in
  // the meantime, `lease_owner` changed and this still fails closed.
  if (row.state !== 'dispatching' || row.lease_owner !== workerId) {
    throw new Error('The submission lease is held by another worker.');
  }
}

function channelFromRow(row: Row): Channel {
  return parseChannel({
    id: row.id,
    orgId: row.org_id,
    backend: row.backend,
    kind: row.kind,
    name: row.name,
    visibility: row.visibility,
    topic: row.topic ?? undefined,
    audienceRoleIds: jsonValue(row.audience_role_ids_json, 'channel audience roles'),
    dmKey: row.dm_key ?? undefined,
    sessionId: row.session_id ?? undefined,
    memberSessionIds: jsonValue(row.member_session_ids_json, 'channel members'),
    leaderSessionId: row.leader_session_id,
    routing: row.routing ?? undefined,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    metadata: jsonValue(row.metadata_json, 'channel metadata'),
  });
}

function messageFromRow(row: Row): Message {
  return parseMessage({
    id: row.id,
    orgId: row.org_id,
    channelId: row.channel_id,
    clientId: row.client_id ?? undefined,
    author: { type: row.author_type, id: row.author_id },
    role: row.role,
    body: row.body,
    threadId: row.thread_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    metadata: jsonValue(row.metadata_json, 'message metadata'),
  });
}

function channelReadsFromRow(row: Row): ChannelReads {
  return parseChannelReads({
    orgId: row.org_id,
    channelId: row.channel_id,
    userId: row.user_id,
    lastReadMessageId: row.last_read_message_id,
    lastReadAt: row.last_read_at,
    muted: row.muted === 1,
    updatedAt: row.updated_at,
  });
}

function threadReadsFromRow(row: Row): ThreadReads {
  return parseThreadReads({
    orgId: row.org_id,
    channelId: row.channel_id,
    threadId: row.thread_id,
    userId: row.user_id,
    lastReadMessageId: row.last_read_message_id,
    lastReadAt: row.last_read_at,
    updatedAt: row.updated_at,
  });
}

function jsonValue(value: unknown, label: string): unknown {
  if (typeof value !== 'string') throw new Error(`Stored ${label} is not JSON text.`);
  return JSON.parse(value) as unknown;
}

function outboxRecordFromRow(row: Row): ConversationOutboxRecord {
  return {
    key: {
      orgId: String(row.org_id) as OrgId,
      userId: String(row.user_id) as UserId,
      clientId: String(row.client_id) as ClientId,
    },
    fingerprint: String(row.fingerprint),
    state: String(row.state) as ConversationSubmissionState,
    attemptCount: Number(row.attempt_count ?? 0),
    nextAttemptAt: row.next_attempt_at === null || row.next_attempt_at === undefined ? null : Number(row.next_attempt_at),
    leaseOwner: row.lease_owner === null || row.lease_owner === undefined ? null : String(row.lease_owner),
    leaseExpiresAt: row.lease_expires_at === null || row.lease_expires_at === undefined ? null : Number(row.lease_expires_at),
    resultJson: row.result_json === null || row.result_json === undefined ? null : String(row.result_json),
    error: row.error === null || row.error === undefined ? null : String(row.error),
    payloadJson: row.payload_json === null || row.payload_json === undefined ? null : String(row.payload_json),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}
