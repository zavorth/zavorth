import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const CONVERSATION_SCHEMA_VERSION = 2;

export function openConversationDatabase(databasePath: string): DatabaseSync {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const database = new DatabaseSync(databasePath, {
    timeout: 5_000,
    enableForeignKeyConstraints: true,
    readBigInts: false,
  });
  try {
    database.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    migrateConversationSchema(database);
    return database;
  } catch (error: unknown) {
    database.close();
    throw error;
  }
}

export function inConversationTransaction<Result>(
  database: DatabaseSync,
  operation: () => Result,
): Result {
  database.exec('BEGIN IMMEDIATE;');
  try {
    const result = operation();
    database.exec('COMMIT;');
    return result;
  } catch (error: unknown) {
    database.exec('ROLLBACK;');
    throw error;
  }
}

function migrateConversationSchema(database: DatabaseSync): void {
  const row = database.prepare('PRAGMA user_version;').get() as { user_version?: number };
  const currentVersion = Number(row.user_version ?? 0);
  if (currentVersion > CONVERSATION_SCHEMA_VERSION) {
    throw new Error(`Conversation database schema ${currentVersion} is newer than this Desktop supports.`);
  }
  if (currentVersion === CONVERSATION_SCHEMA_VERSION) return;

  inConversationTransaction(database, () => {
    if (currentVersion === 0) {
      createSchemaV2(database);
      database.exec(`PRAGMA user_version = ${CONVERSATION_SCHEMA_VERSION};`);
      return;
    }
    if (currentVersion === 1) {
      migrateV1ToV2(database);
      database.exec(`PRAGMA user_version = ${CONVERSATION_SCHEMA_VERSION};`);
      return;
    }
  });
}

function migrateV1ToV2(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE conversation_submissions_v2 (
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('pending', 'dispatching', 'completed', 'failed', 'needs_reconciliation')),
      attempt_count INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER,
      lease_owner TEXT,
      lease_expires_at INTEGER,
      result_json TEXT,
      error TEXT,
      payload_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (org_id, user_id, client_id)
    ) STRICT;

    INSERT INTO conversation_submissions_v2 (
      org_id, user_id, client_id, fingerprint, state, attempt_count,
      next_attempt_at, lease_owner, lease_expires_at, result_json, error,
      payload_json, created_at, updated_at
    )
    SELECT
      org_id, user_id, client_id, fingerprint, state, 0,
      NULL, NULL, NULL, result_json, error,
      NULL, created_at, updated_at
    FROM conversation_submissions;

    DROP TABLE conversation_submissions;
    ALTER TABLE conversation_submissions_v2 RENAME TO conversation_submissions;

    CREATE INDEX conversation_submissions_updated
      ON conversation_submissions (org_id, updated_at DESC);

    CREATE INDEX conversation_submissions_outbox
      ON conversation_submissions (org_id, state, next_attempt_at, lease_expires_at);
  `);
}

function createSchemaV2(database: DatabaseSync): void {
  database.exec(`
      CREATE TABLE IF NOT EXISTS channels (
        org_id TEXT NOT NULL,
        id TEXT NOT NULL,
        backend TEXT NOT NULL CHECK (backend IN ('local', 'gateway')),
        kind TEXT NOT NULL CHECK (kind IN ('channel', 'dm')),
        name TEXT NOT NULL,
        visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private', 'role_restricted', 'user_only')),
        topic TEXT,
        audience_role_ids_json TEXT NOT NULL,
        dm_key TEXT,
        session_id TEXT,
        member_session_ids_json TEXT NOT NULL,
        leader_session_id TEXT,
        routing TEXT CHECK (routing IS NULL OR routing IN ('everyone', 'lead', 'auto')),
        created_by_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        archived_at INTEGER,
        metadata_json TEXT NOT NULL,
        PRIMARY KEY (org_id, id)
      ) STRICT;

      CREATE UNIQUE INDEX channels_dm_key
        ON channels (org_id, dm_key)
        WHERE dm_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS messages (
        org_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        id TEXT NOT NULL,
        client_id TEXT,
        author_type TEXT NOT NULL CHECK (author_type IN ('person', 'agent', 'system')),
        author_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
        body TEXT NOT NULL,
        thread_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        metadata_json TEXT NOT NULL,
        PRIMARY KEY (org_id, channel_id, id),
        FOREIGN KEY (org_id, channel_id) REFERENCES channels (org_id, id) ON DELETE CASCADE
      ) STRICT;

      CREATE UNIQUE INDEX messages_client_id
        ON messages (org_id, channel_id, client_id)
        WHERE client_id IS NOT NULL;

      CREATE INDEX messages_channel_history
        ON messages (org_id, channel_id, created_at DESC, id DESC);

      CREATE TABLE IF NOT EXISTS channel_reads (
        org_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_read_message_id TEXT,
        last_read_at INTEGER,
        muted INTEGER NOT NULL CHECK (muted IN (0, 1)),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, channel_id, user_id),
        FOREIGN KEY (org_id, channel_id) REFERENCES channels (org_id, id) ON DELETE CASCADE
      ) STRICT;

      CREATE TABLE IF NOT EXISTS thread_reads (
        org_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_read_message_id TEXT,
        last_read_at INTEGER,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, channel_id, thread_id, user_id),
        FOREIGN KEY (org_id, channel_id) REFERENCES channels (org_id, id) ON DELETE CASCADE
      ) STRICT;

      CREATE TABLE IF NOT EXISTS presence (
        org_id TEXT NOT NULL,
        subject_type TEXT NOT NULL CHECK (subject_type IN ('person', 'agent')),
        subject_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('online', 'away', 'busy', 'hidden', 'offline')),
        last_seen_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, subject_type, subject_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS conversation_submissions (
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('pending', 'dispatching', 'completed', 'failed', 'needs_reconciliation')),
        attempt_count INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER,
        lease_owner TEXT,
        lease_expires_at INTEGER,
        result_json TEXT,
        error TEXT,
        payload_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, user_id, client_id)
      ) STRICT;

      CREATE INDEX conversation_submissions_updated
        ON conversation_submissions (org_id, updated_at DESC);

      CREATE INDEX conversation_submissions_outbox
        ON conversation_submissions (org_id, state, next_attempt_at, lease_expires_at);
    `);
}
