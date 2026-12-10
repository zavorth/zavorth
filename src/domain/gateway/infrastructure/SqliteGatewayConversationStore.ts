import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Channel,
  ChannelReads,
  ChannelViewMode,
  ChannelVisibility,
  ClientId,
  ConversationAuditEvent,
  ConversationCategory,
  ConversationId,
  ConversationMember,
  ConversationMemberRole,
  ConversationMemberType,
  ConversationSpace,
  MessageId,
  OrgId,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  Presence,
  SessionId,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
  ThreadReads,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  ApprovalAuditEntry,
  ConversationApprovalRecord,
  ConversationApprovalStatus,
} from '../application/GatewayConversationApprovalService.js';
import type {
  ConversationDeviceCursor,
  ConversationEventSeq,
  ConversationRealtimeEvent,
  PersistedConversationEvent,
  ServerMessageRecord,
} from '../application/GatewayConversationRealtimeService.js';
import type { ThreadMessage } from '../application/GatewayThreadPinFollowService.js';
import type {
  GatewayConversationStorePort,
  HostStoredSubmission,
} from '../application/GatewayConversationStorePort.js';
import { logger } from '../../../logger.js';

const CURRENT_SCHEMA_VERSION = 10;

const MAX_PERSISTED_EVENTS_PER_ORG = 10_000;

const HOST_SUBMISSIONS_V2_COLUMNS_DDL = `
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('in_flight', 'completed', 'indeterminate')),
  result_json TEXT,
  error_message TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, user_id, client_id)
`;

type MigratableTableName = 'host_submissions' | 'host_approvals' | 'host_invites' | 'host_spaces';

interface SqliteTableInfoRow {
  readonly name: string;
}

interface SqliteMasterRow {
  readonly sql: string | null;
}

interface SqliteUserVersionRow {
  readonly user_version: number;
}

export type { HostStoredSubmission } from '../application/GatewayConversationStorePort.js';

/**
 * Durable SQLite store for host-side multi-tenant conversations, members,
 * idempotency receipts, audit logs, and approvals using Node's built-in node:sqlite.
 */
export class SqliteGatewayConversationStore implements GatewayConversationStorePort {
  readonly databasePath: string;
  readonly #db: DatabaseSync;
  #closed = false;

  constructor(databasePath: string = ':memory:') {
    this.databasePath = databasePath;
    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
    }
    this.#db = new DatabaseSync(databasePath, { timeout: 5_000, readBigInts: false });
    try {
      this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
      this.#migrate();
    } catch (error: unknown) {
      this.#db.close();
      this.#closed = true;
      throw error;
    }
  }

  close(): void {
    if (this.#closed) return;
    this.#db.close();
    this.#closed = true;
  }

  #migrate(): void {
    const userVersion = this.#readUserVersion();
    if (userVersion === CURRENT_SCHEMA_VERSION) {
      return;
    }
    if (userVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(
        `Unsupported gateway conversation store schema version ${userVersion}; expected <= ${CURRENT_SCHEMA_VERSION}.`,
      );
    }

    this.#runInTransaction(() => {
      this.#ensureBaseTables();
      this.#migrateHostChannelsColumns();
      this.#migrateHostInvitesColumns();
      this.#migrateHostSpacesColumns();
      this.#migrateHostSubmissionsTable();
      this.#migrateHostApprovalsTable();
      this.#db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
    });
  }

  #ensureBaseTables(): void {
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS host_channels (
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
        category_id TEXT,
        icon TEXT,
        color TEXT,
        default_view TEXT NOT NULL DEFAULT 'stream',
        position INTEGER NOT NULL DEFAULT 0,
        sync_permissions INTEGER NOT NULL DEFAULT 1,
        slowmode_seconds INTEGER NOT NULL DEFAULT 0,
        archived_at INTEGER,
        PRIMARY KEY (org_id, id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_categories (
        org_id TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        icon TEXT,
        color TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        default_visibility TEXT,
        audience_role_ids_json TEXT NOT NULL DEFAULT '[]',
        collapsed_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, id)
      ) STRICT;

      CREATE UNIQUE INDEX IF NOT EXISTS host_channels_dm_key
        ON host_channels (org_id, dm_key)
        WHERE dm_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS host_members (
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

      CREATE TABLE IF NOT EXISTS host_channel_reads (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_read_message_id TEXT,
        last_read_at INTEGER,
        muted INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, conversation_id, user_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_thread_reads (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_read_message_id TEXT,
        last_read_at INTEGER,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, conversation_id, thread_id, user_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_presence (
        org_id TEXT NOT NULL,
        subject_type TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        status TEXT NOT NULL,
        last_seen_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, subject_type, subject_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_conversation_event_seq (
        org_id TEXT NOT NULL PRIMARY KEY,
        seq INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_submissions (${HOST_SUBMISSIONS_V2_COLUMNS_DDL}) STRICT;

      CREATE TABLE IF NOT EXISTS host_audit (
        id TEXT NOT NULL PRIMARY KEY,
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_approvals (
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
        execution_status TEXT NOT NULL DEFAULT 'not_started',
        execution_error TEXT,
        expires_at INTEGER,
        created_at INTEGER NOT NULL,
        decided_at INTEGER,
        decided_by TEXT,
        executed_at INTEGER,
        revision INTEGER NOT NULL DEFAULT 1
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_approval_audit (
        id TEXT NOT NULL PRIMARY KEY,
        approval_id TEXT NOT NULL,
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        event TEXT NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_message_reactions (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        emoji TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, conversation_id, message_id, user_id, emoji)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_permission_overrides (
        id TEXT NOT NULL PRIMARY KEY,
        org_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('category', 'channel')),
        scope_id TEXT NOT NULL,
        target_type TEXT NOT NULL CHECK (target_type IN ('role', 'member', 'agent')),
        target_id TEXT NOT NULL,
        allow_json TEXT NOT NULL,
        deny_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (org_id, scope_type, scope_id, target_type, target_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_spaces (
        id TEXT NOT NULL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        color TEXT,
        allow_external_zavorth_peers INTEGER NOT NULL DEFAULT 1,
        transport_adapter TEXT,
        host_endpoint TEXT,
        created_by_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_invites (
        code TEXT NOT NULL PRIMARY KEY,
        space_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('person', 'zavorth_peer')),
        role TEXT NOT NULL,
        label TEXT,
        node_id TEXT,
        host_endpoint TEXT,
        max_uses INTEGER,
        uses INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER,
        revoked_at INTEGER,
        created_by_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_space_members (
        space_id TEXT NOT NULL,
        member_type TEXT NOT NULL CHECK (member_type IN ('person', 'zavorth_peer')),
        member_id TEXT NOT NULL,
        role TEXT NOT NULL,
        node_id TEXT,
        peer_label TEXT,
        peer_endpoint TEXT,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (space_id, member_type, member_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_pins (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        pinned_by TEXT NOT NULL,
        pinned_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, conversation_id, message_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_follows (
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        thread_key TEXT NOT NULL,
        thread_id TEXT,
        followed_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, user_id, conversation_id, thread_key)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_mention_notifications (
        id TEXT NOT NULL PRIMARY KEY,
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        thread_id TEXT,
        author_id TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_conversation_events (
        org_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        event_id TEXT NOT NULL,
        conversation_id TEXT,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        target_user_ids_json TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, seq)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_device_cursors (
        org_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, user_id, device_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_message_index (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        thread_id TEXT,
        author_type TEXT NOT NULL,
        author_id TEXT NOT NULL,
        mentioned_user_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        PRIMARY KEY (org_id, conversation_id, message_id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS host_thread_messages (
        org_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        root_message_id TEXT,
        author_type TEXT NOT NULL,
        author_id TEXT NOT NULL,
        body TEXT NOT NULL,
        mentions_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        PRIMARY KEY (org_id, conversation_id, message_id)
      ) STRICT;
    `);
  }

  #migrateHostSubmissionsTable(): void {
    const columns = this.#readTableColumns('host_submissions');
    const tableSql = this.#readTableSql('host_submissions');
    const hasErrorMessage = columns.has('error_message');
    const hasIndeterminateCheck =
      tableSql.includes("'indeterminate'") || tableSql.includes('"indeterminate"');

    if (hasErrorMessage && hasIndeterminateCheck) {
      return;
    }

    // SQLite cannot alter an existing CHECK constraint in place, so rebuild the table atomically.
    const errorMessageExpr = hasErrorMessage ? 'error_message' : 'NULL';
    this.#db.exec(`
      DROP TABLE IF EXISTS host_submissions_v2;

      CREATE TABLE host_submissions_v2 (${HOST_SUBMISSIONS_V2_COLUMNS_DDL}) STRICT;

      INSERT INTO host_submissions_v2 (
        org_id, user_id, client_id, fingerprint, state, result_json, error_message, updated_at
      )
      SELECT
        org_id, user_id, client_id, fingerprint, state, result_json, ${errorMessageExpr}, updated_at
      FROM host_submissions;

      DROP TABLE host_submissions;
      ALTER TABLE host_submissions_v2 RENAME TO host_submissions;
    `);
  }

  #migrateHostApprovalsTable(): void {
    const columns = this.#readTableColumns('host_approvals');

    if (!columns.has('execution_status')) {
      this.#db.exec(`
        ALTER TABLE host_approvals ADD COLUMN execution_status TEXT NOT NULL DEFAULT 'not_started';
        UPDATE host_approvals SET execution_status = 'succeeded' WHERE executed_at IS NOT NULL;
      `);
    }

    if (!columns.has('execution_error')) {
      this.#db.exec('ALTER TABLE host_approvals ADD COLUMN execution_error TEXT;');
    }

    if (!columns.has('revision')) {
      this.#db.exec('ALTER TABLE host_approvals ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;');
    }
  }

  #migrateHostInvitesColumns(): void {
    const columns = this.#readTableColumns('host_invites');

    if (!columns.has('node_id')) {
      this.#db.exec('ALTER TABLE host_invites ADD COLUMN node_id TEXT;');
    }

    if (!columns.has('host_endpoint')) {
      this.#db.exec('ALTER TABLE host_invites ADD COLUMN host_endpoint TEXT;');
    }
  }

  #migrateHostSpacesColumns(): void {
    const columns = this.#readTableColumns('host_spaces');

    if (!columns.has('transport_adapter')) {
      this.#db.exec('ALTER TABLE host_spaces ADD COLUMN transport_adapter TEXT;');
    }

    if (!columns.has('host_endpoint')) {
      this.#db.exec('ALTER TABLE host_spaces ADD COLUMN host_endpoint TEXT;');
    }
  }

  #readUserVersion(): number {
    const row = this.#db.prepare('PRAGMA user_version;').get() as unknown as SqliteUserVersionRow | undefined;
    return Number(row?.user_version ?? 0);
  }

  #readTableColumns(tableName: MigratableTableName): Set<string> {
    const rows = this.#db
      .prepare(`PRAGMA table_info(${tableName});`)
      .all() as unknown as readonly SqliteTableInfoRow[];
    return new Set(rows.map((row) => String(row.name)));
  }

  #readTableSql(tableName: MigratableTableName): string {
    const row = this.#db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?;")
      .get(tableName) as unknown as SqliteMasterRow | undefined;
    return String(row?.sql ?? '');
  }

  #runInTransaction(work: () => void): void {
    this.#db.exec('BEGIN IMMEDIATE;');
    try {
      work();
      this.#db.exec('COMMIT;');
    } catch (error: unknown) {
      try {
        this.#db.exec('ROLLBACK;');
      } catch (error) { logger.debug('Preserve the original migration failure if rollback fails after connection loss.', error); }
      throw error;
    }
  }

  getChannel(orgId: OrgId, id: ConversationId): Channel | null {
    const row = this.#db
      .prepare('SELECT * FROM host_channels WHERE org_id = ? AND id = ?;')
      .get(orgId, id) as Record<string, unknown> | undefined;
    return row ? channelFromRow(row) : null;
  }

  getChannelByDmKey(orgId: OrgId, dmKey: string): Channel | null {
    const row = this.#db
      .prepare('SELECT * FROM host_channels WHERE org_id = ? AND dm_key = ?;')
      .get(orgId, dmKey) as Record<string, unknown> | undefined;
    return row ? channelFromRow(row) : null;
  }

  listChannelsByOrg(orgId: OrgId): readonly Channel[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_channels WHERE org_id = ? ORDER BY updated_at DESC, id ASC;')
      .all(orgId) as unknown as Record<string, unknown>[];
    return rows.map(channelFromRow);
  }

  #migrateHostChannelsColumns(): void {
    const existingCols = new Set(
      (
        this.#db.prepare('PRAGMA table_info(host_channels);').all() as unknown as Array<{
          readonly name?: string;
        }>
      )
        .map((c) => c.name)
        .filter((n): n is string => typeof n === 'string'),
    );
    const additions: readonly [string, string][] = [
      ['category_id', 'TEXT'],
      ['icon', 'TEXT'],
      ['color', 'TEXT'],
      ['default_view', "TEXT NOT NULL DEFAULT 'stream'"],
      ['position', 'INTEGER NOT NULL DEFAULT 0'],
      ['sync_permissions', 'INTEGER NOT NULL DEFAULT 1'],
      ['slowmode_seconds', 'INTEGER NOT NULL DEFAULT 0'],
      ['archived_at', 'INTEGER'],
    ];
    for (const [col, def] of additions) {
      if (!existingCols.has(col)) {
        this.#db.exec(`ALTER TABLE host_channels ADD COLUMN ${col} ${def};`);
      }
    }
  }

  saveChannel(channel: Channel): void {
    this.#db.prepare(`
      INSERT INTO host_channels (
        org_id, id, kind, name, visibility, topic, audience_role_ids_json,
        dm_key, member_session_ids_json, created_by_user_id, created_at, updated_at,
        category_id, icon, color, default_view, position, sync_permissions, slowmode_seconds, archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, id) DO UPDATE SET
        name = excluded.name,
        visibility = excluded.visibility,
        topic = excluded.topic,
        audience_role_ids_json = excluded.audience_role_ids_json,
        member_session_ids_json = excluded.member_session_ids_json,
        updated_at = excluded.updated_at,
        category_id = excluded.category_id,
        icon = excluded.icon,
        color = excluded.color,
        default_view = excluded.default_view,
        position = excluded.position,
        sync_permissions = excluded.sync_permissions,
        slowmode_seconds = excluded.slowmode_seconds,
        archived_at = excluded.archived_at;
    `).run(
      channel.orgId,
      channel.id,
      channel.kind,
      channel.name,
      channel.visibility,
      channel.topic ?? null,
      JSON.stringify(channel.audienceRoleIds),
      channel.dmKey ?? null,
      JSON.stringify(channel.memberSessionIds),
      channel.createdByUserId,
      channel.createdAt,
      channel.updatedAt,
      channel.categoryId ?? null,
      channel.icon ?? null,
      channel.color ?? null,
      channel.defaultView ?? 'stream',
      channel.position ?? 0,
      channel.syncPermissions === false ? 0 : 1,
      channel.slowmodeSeconds ?? 0,
      channel.archivedAt ?? null,
    );
  }

  listCategoriesByOrg(orgId: OrgId): readonly ConversationCategory[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_categories WHERE org_id = ? ORDER BY position ASC, created_at ASC, id ASC;')
      .all(orgId) as unknown as Record<string, unknown>[];
    return rows.map(categoryFromRow);
  }

  getCategory(orgId: OrgId, id: string): ConversationCategory | null {
    const row = this.#db
      .prepare('SELECT * FROM host_categories WHERE org_id = ? AND id = ?;')
      .get(orgId, id) as Record<string, unknown> | undefined;
    return row ? categoryFromRow(row) : null;
  }

  saveCategory(category: ConversationCategory): void {
    this.#db.prepare(`
      INSERT INTO host_categories (
        org_id, id, name, icon, color, position, default_visibility,
        audience_role_ids_json, collapsed_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, id) DO UPDATE SET
        name = excluded.name,
        icon = excluded.icon,
        color = excluded.color,
        position = excluded.position,
        default_visibility = excluded.default_visibility,
        audience_role_ids_json = excluded.audience_role_ids_json,
        collapsed_default = excluded.collapsed_default,
        updated_at = excluded.updated_at;
    `).run(
      category.orgId,
      category.id,
      category.name,
      category.icon ?? null,
      category.color ?? null,
      category.position,
      category.defaultVisibility ?? null,
      JSON.stringify(category.audienceRoleIds ?? []),
      category.collapsedDefault ? 1 : 0,
      category.createdAt,
      category.updatedAt,
    );
  }

  deleteCategory(orgId: OrgId, id: string): boolean {
    this.#db
      .prepare('UPDATE host_channels SET category_id = NULL WHERE org_id = ? AND category_id = ?;')
      .run(orgId, id);
    this.#db
      .prepare("DELETE FROM host_permission_overrides WHERE org_id = ? AND scope_type = 'category' AND scope_id = ?;")
      .run(orgId, id);
    const res = this.#db
      .prepare('DELETE FROM host_categories WHERE org_id = ? AND id = ?;')
      .run(orgId, id);
    return Number(res.changes) > 0;
  }

  listPermissionOverrides(
    orgId: OrgId,
    scopeType: PermissionScopeType,
    scopeId: string,
  ): readonly PermissionOverride[] {
    const rows = this.#db
      .prepare(`
        SELECT * FROM host_permission_overrides
        WHERE org_id = ? AND scope_type = ? AND scope_id = ?
        ORDER BY updated_at ASC;
      `)
      .all(orgId, scopeType, scopeId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      orgId: String(row.org_id) as OrgId,
      scopeType: String(row.scope_type) as PermissionScopeType,
      scopeId: String(row.scope_id),
      targetType: String(row.target_type) as PermissionTargetType,
      targetId: String(row.target_id),
      allow: JSON.parse(String(row.allow_json)) as readonly PermissionFlag[],
      deny: JSON.parse(String(row.deny_json)) as readonly PermissionFlag[],
      updatedAt: Number(row.updated_at),
    }));
  }

  savePermissionOverride(override: PermissionOverride): void {
    this.#db.prepare(`
      INSERT INTO host_permission_overrides (
        id, org_id, scope_type, scope_id, target_type, target_id, allow_json, deny_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, scope_type, scope_id, target_type, target_id) DO UPDATE SET
        allow_json = excluded.allow_json,
        deny_json = excluded.deny_json,
        updated_at = excluded.updated_at;
    `).run(
      override.id,
      override.orgId,
      override.scopeType,
      override.scopeId,
      override.targetType,
      override.targetId,
      JSON.stringify(override.allow),
      JSON.stringify(override.deny),
      override.updatedAt,
    );
  }

  deletePermissionOverride(
    orgId: OrgId,
    scopeType: PermissionScopeType,
    scopeId: string,
    targetType: PermissionTargetType,
    targetId: string,
  ): boolean {
    const res = this.#db
      .prepare(`
        DELETE FROM host_permission_overrides
        WHERE org_id = ? AND scope_type = ? AND scope_id = ? AND target_type = ? AND target_id = ?;
      `)
      .run(orgId, scopeType, scopeId, targetType, targetId);
    return Number(res.changes) > 0;
  }

  listSpaces(): readonly ConversationSpace[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_spaces ORDER BY created_at ASC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id) as OrgId,
      name: String(row.name),
      description: row.description ? String(row.description) : null,
      icon: row.icon ? String(row.icon) : null,
      color: row.color ? String(row.color) : null,
      allowExternalZavorthPeers: Number(row.allow_external_zavorth_peers ?? 1) === 1,
      transportAdapter: row.transport_adapter ? (String(row.transport_adapter) as ConversationSpace['transportAdapter']) : null,
      hostEndpoint: row.host_endpoint ? String(row.host_endpoint) : null,
      createdByUserId: String(row.created_by_user_id) as UserId,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    }));
  }

  getSpace(spaceId: OrgId): ConversationSpace | null {
    const row = this.#db
      .prepare('SELECT * FROM host_spaces WHERE id = ?;')
      .get(spaceId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id) as OrgId,
      name: String(row.name),
      description: row.description ? String(row.description) : null,
      icon: row.icon ? String(row.icon) : null,
      color: row.color ? String(row.color) : null,
      allowExternalZavorthPeers: Number(row.allow_external_zavorth_peers ?? 1) === 1,
      transportAdapter: row.transport_adapter ? (String(row.transport_adapter) as ConversationSpace['transportAdapter']) : null,
      hostEndpoint: row.host_endpoint ? String(row.host_endpoint) : null,
      createdByUserId: String(row.created_by_user_id) as UserId,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  saveSpace(space: ConversationSpace): void {
    this.#db.prepare(`
      INSERT INTO host_spaces (
        id, name, description, icon, color, allow_external_zavorth_peers,
        transport_adapter, host_endpoint, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        icon = excluded.icon,
        color = excluded.color,
        allow_external_zavorth_peers = excluded.allow_external_zavorth_peers,
        transport_adapter = excluded.transport_adapter,
        host_endpoint = excluded.host_endpoint,
        updated_at = excluded.updated_at;
    `).run(
      space.id,
      space.name,
      space.description ?? null,
      space.icon ?? null,
      space.color ?? null,
      space.allowExternalZavorthPeers === false ? 0 : 1,
      space.transportAdapter ?? null,
      space.hostEndpoint ?? null,
      space.createdByUserId,
      space.createdAt,
      space.updatedAt,
    );
  }

  deleteSpace(spaceId: OrgId): boolean {
    let deleted = false;
    this.#runInTransaction(() => {
      const res = this.#db.prepare('DELETE FROM host_spaces WHERE id = ?;').run(spaceId);
      deleted = Number(res.changes) > 0;
      if (!deleted) return;
      this.#db.prepare('DELETE FROM host_space_members WHERE space_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_invites WHERE space_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_channels WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_categories WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_permission_overrides WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_members WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_pins WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_follows WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_message_reactions WHERE org_id = ?;').run(spaceId);
      this.#db.prepare('DELETE FROM host_mention_notifications WHERE org_id = ?;').run(spaceId);
    });
    return deleted;
  }

  listInvitesBySpace(spaceId: OrgId): readonly SpaceInvite[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_invites WHERE space_id = ? ORDER BY created_at DESC;')
      .all(spaceId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      code: String(row.code),
      spaceId: String(row.space_id) as OrgId,
      kind: String(row.kind) as SpaceInviteKind,
      role: String(row.role) as ConversationMemberRole,
      label: row.label ? String(row.label) : null,
      nodeId: row.node_id ? String(row.node_id) : null,
      hostEndpoint: row.host_endpoint ? String(row.host_endpoint) : null,
      maxUses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
      uses: Number(row.uses ?? 0),
      expiresAt: row.expires_at !== null && row.expires_at !== undefined ? Number(row.expires_at) : null,
      revokedAt: row.revoked_at !== null && row.revoked_at !== undefined ? Number(row.revoked_at) : null,
      createdByUserId: String(row.created_by_user_id) as UserId,
      createdAt: Number(row.created_at),
    }));
  }

  getInvite(code: string): SpaceInvite | null {
    const row = this.#db
      .prepare('SELECT * FROM host_invites WHERE code = ?;')
      .get(code) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      code: String(row.code),
      spaceId: String(row.space_id) as OrgId,
      kind: String(row.kind) as SpaceInviteKind,
      role: String(row.role) as ConversationMemberRole,
      label: row.label ? String(row.label) : null,
      nodeId: row.node_id ? String(row.node_id) : null,
      hostEndpoint: row.host_endpoint ? String(row.host_endpoint) : null,
      maxUses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
      uses: Number(row.uses ?? 0),
      expiresAt: row.expires_at !== null && row.expires_at !== undefined ? Number(row.expires_at) : null,
      revokedAt: row.revoked_at !== null && row.revoked_at !== undefined ? Number(row.revoked_at) : null,
      createdByUserId: String(row.created_by_user_id) as UserId,
      createdAt: Number(row.created_at),
    };
  }

  saveInvite(invite: SpaceInvite): void {
    this.#db.prepare(`
      INSERT INTO host_invites (
        code, space_id, kind, role, label, node_id, host_endpoint, max_uses, uses, expires_at, revoked_at,
        created_by_user_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (code) DO UPDATE SET
        uses = excluded.uses,
        revoked_at = excluded.revoked_at;
    `).run(
      invite.code,
      invite.spaceId,
      invite.kind,
      invite.role,
      invite.label ?? null,
      invite.nodeId ?? null,
      invite.hostEndpoint ?? null,
      invite.maxUses ?? null,
      invite.uses,
      invite.expiresAt ?? null,
      invite.revokedAt ?? null,
      invite.createdByUserId,
      invite.createdAt,
    );
  }

  listSpaceMembers(spaceId: OrgId): readonly SpaceMember[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_space_members WHERE space_id = ? ORDER BY joined_at ASC;')
      .all(spaceId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      spaceId: String(row.space_id) as OrgId,
      memberType: String(row.member_type) === 'zavorth_peer' ? 'zavorth_peer' : 'person',
      memberId: String(row.member_id),
      role: String(row.role) as ConversationMemberRole,
      nodeId: row.node_id ? String(row.node_id) : null,
      peerLabel: row.peer_label ? String(row.peer_label) : null,
      peerEndpoint: row.peer_endpoint ? String(row.peer_endpoint) : null,
      joinedAt: Number(row.joined_at),
    }));
  }

  saveSpaceMember(member: SpaceMember): void {
    this.#db.prepare(`
      INSERT INTO host_space_members (
        space_id, member_type, member_id, role, node_id, peer_label, peer_endpoint, joined_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (space_id, member_type, member_id) DO UPDATE SET
        role = excluded.role,
        node_id = excluded.node_id,
        peer_label = excluded.peer_label,
        peer_endpoint = excluded.peer_endpoint;
    `).run(
      member.spaceId,
      member.memberType,
      member.memberId,
      member.role,
      member.nodeId ?? null,
      member.peerLabel ?? null,
      member.peerEndpoint ?? null,
      member.joinedAt,
    );
  }

  deleteSpaceMember(
    spaceId: OrgId,
    memberType: 'person' | 'zavorth_peer',
    memberId: string,
  ): boolean {
    let removed = false;
    this.#runInTransaction(() => {
      const res = this.#db
        .prepare('DELETE FROM host_space_members WHERE space_id = ? AND member_type = ? AND member_id = ?;')
        .run(spaceId, memberType, memberId);
      removed = Number(res.changes) > 0;
      if (removed) {
        const channelMemberType = memberType === 'zavorth_peer' ? 'agent' : 'person';
        this.#db
          .prepare('DELETE FROM host_members WHERE org_id = ? AND member_type = ? AND member_id = ?;')
          .run(spaceId, channelMemberType, memberId);
      }
    });
    return removed;
  }

  findChannelOrgId(channelId: ConversationId): OrgId | null {
    const row = this.#db
      .prepare('SELECT org_id FROM host_channels WHERE id = ? LIMIT 1;')
      .get(channelId) as Record<string, unknown> | undefined;
    return row?.org_id ? (String(row.org_id) as OrgId) : null;
  }

  saveMember(member: ConversationMember): void {
    this.#db.prepare(`
      INSERT INTO host_members (
        org_id, conversation_id, member_type, member_id, role, auto_reply, joined_at, left_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, conversation_id, member_type, member_id) DO UPDATE SET
        role = excluded.role,
        auto_reply = excluded.auto_reply,
        joined_at = excluded.joined_at,
        left_at = excluded.left_at;
    `).run(
      member.orgId,
      member.conversationId,
      member.memberType,
      member.memberId,
      member.role,
      member.autoReply === undefined ? null : member.autoReply ? 1 : 0,
      member.joinedAt,
      member.leftAt ?? null,
    );
  }

  getMember(
    orgId: OrgId,
    conversationId: ConversationId,
    memberType: ConversationMemberType,
    memberId: string,
  ): ConversationMember | null {
    const row = this.#db.prepare(`
      SELECT * FROM host_members
      WHERE org_id = ? AND conversation_id = ? AND member_type = ? AND member_id = ?;
    `).get(orgId, conversationId, memberType, memberId) as Record<string, unknown> | undefined;
    return row ? memberFromRow(row) : null;
  }

  listMembers(orgId: OrgId, conversationId: ConversationId): readonly ConversationMember[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_members
      WHERE org_id = ? AND conversation_id = ? AND left_at IS NULL
      ORDER BY joined_at ASC;
    `).all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map(memberFromRow);
  }

  saveChannelRead(read: ChannelReads): void {
    this.#db.prepare(`
      INSERT INTO host_channel_reads (
        org_id, conversation_id, user_id, last_read_message_id, last_read_at, muted, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, conversation_id, user_id) DO UPDATE SET
        last_read_message_id = excluded.last_read_message_id,
        last_read_at = excluded.last_read_at,
        muted = excluded.muted,
        updated_at = excluded.updated_at;
    `).run(
      read.orgId,
      read.channelId,
      read.userId,
      read.lastReadMessageId,
      read.lastReadAt,
      read.muted ? 1 : 0,
      read.updatedAt,
    );
  }

  listChannelReads(orgId: OrgId, userId: UserId): readonly ChannelReads[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_channel_reads
      WHERE org_id = ? AND user_id = ?
      ORDER BY updated_at DESC, conversation_id ASC;
    `).all(orgId, userId) as unknown as Record<string, unknown>[];
    return rows.map(channelReadFromRow);
  }

  listAllChannelReads(): readonly ChannelReads[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_channel_reads ORDER BY updated_at DESC, conversation_id ASC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map(channelReadFromRow);
  }

  saveThreadRead(read: ThreadReads): void {
    this.#db.prepare(`
      INSERT INTO host_thread_reads (
        org_id, conversation_id, thread_id, user_id, last_read_message_id, last_read_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, conversation_id, thread_id, user_id) DO UPDATE SET
        last_read_message_id = excluded.last_read_message_id,
        last_read_at = excluded.last_read_at,
        updated_at = excluded.updated_at;
    `).run(
      read.orgId,
      read.channelId,
      read.threadId,
      read.userId,
      read.lastReadMessageId,
      read.lastReadAt,
      read.updatedAt,
    );
  }

  listThreadReads(orgId: OrgId, userId: UserId): readonly ThreadReads[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_thread_reads
      WHERE org_id = ? AND user_id = ?
      ORDER BY updated_at DESC, conversation_id ASC, thread_id ASC;
    `).all(orgId, userId) as unknown as Record<string, unknown>[];
    return rows.map(threadReadFromRow);
  }

  listAllThreadReads(): readonly ThreadReads[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_thread_reads ORDER BY updated_at DESC, conversation_id ASC, thread_id ASC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map(threadReadFromRow);
  }

  savePresence(presence: Presence): void {
    this.#db.prepare(`
      INSERT INTO host_presence (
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

  listPresence(orgId: OrgId): readonly Presence[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_presence
      WHERE org_id = ?
      ORDER BY updated_at DESC, subject_type ASC, subject_id ASC;
    `).all(orgId) as unknown as Record<string, unknown>[];
    return rows.map(presenceFromRow);
  }

  listAllPresence(): readonly Presence[] {
    const rows = this.#db
      .prepare('SELECT * FROM host_presence ORDER BY updated_at DESC, subject_type ASC, subject_id ASC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map(presenceFromRow);
  }

  saveEventSeq(orgId: OrgId, seq: number): void {
    this.#db.prepare(`
      INSERT INTO host_conversation_event_seq (org_id, seq) VALUES (?, ?)
      ON CONFLICT (org_id) DO UPDATE SET seq = MAX(host_conversation_event_seq.seq, excluded.seq);
    `).run(orgId, seq);
  }

  listAllEventSeqs(): readonly ConversationEventSeq[] {
    const rows = this.#db
      .prepare('SELECT org_id, seq FROM host_conversation_event_seq ORDER BY org_id ASC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      orgId: String(row.org_id) as OrgId,
      seq: Number(row.seq),
    }));
  }

  saveEvent(
    event: ConversationRealtimeEvent,
    targetUserIds: readonly UserId[] | null,
  ): void {
    this.#runInTransaction(() => {
      this.#db.prepare(`
        INSERT INTO host_conversation_events (
          org_id, seq, event_id, conversation_id, type, payload_json,
          target_user_ids_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (org_id, seq) DO UPDATE SET
          event_id = excluded.event_id,
          conversation_id = excluded.conversation_id,
          type = excluded.type,
          payload_json = excluded.payload_json,
          target_user_ids_json = excluded.target_user_ids_json,
          created_at = excluded.created_at;
      `).run(
        event.orgId,
        event.seq,
        event.id,
        event.conversationId ?? null,
        event.type,
        JSON.stringify(event.payload),
        targetUserIds ? JSON.stringify(targetUserIds) : null,
        event.createdAt,
      );
      this.#db.prepare(`
        INSERT INTO host_conversation_event_seq (org_id, seq) VALUES (?, ?)
        ON CONFLICT (org_id) DO UPDATE SET seq = MAX(host_conversation_event_seq.seq, excluded.seq);
      `).run(event.orgId, event.seq);
      this.#db.prepare(`
        DELETE FROM host_conversation_events
        WHERE org_id = ? AND seq <= ?;
      `).run(event.orgId, event.seq - MAX_PERSISTED_EVENTS_PER_ORG);
    });
  }

  listAllEvents(): readonly PersistedConversationEvent[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_conversation_events ORDER BY org_id ASC, seq ASC;
    `).all() as unknown as Record<string, unknown>[];
    return rows.map((row) => {
      const rawTargets = row.target_user_ids_json === null || row.target_user_ids_json === undefined
        ? null
        : JSON.parse(String(row.target_user_ids_json)) as unknown;
      return {
        event: {
          id: String(row.event_id),
          seq: Number(row.seq),
          orgId: String(row.org_id) as OrgId,
          ...(row.conversation_id === null || row.conversation_id === undefined
            ? {}
            : { conversationId: String(row.conversation_id) as ConversationId }),
          type: String(row.type) as ConversationRealtimeEvent['type'],
          payload: JSON.parse(String(row.payload_json)) as Readonly<Record<string, unknown>>,
          createdAt: Number(row.created_at),
        },
        targetUserIds: Array.isArray(rawTargets)
          ? rawTargets.filter((id): id is UserId => typeof id === 'string')
          : null,
      };
    });
  }

  saveDeviceCursor(cursor: ConversationDeviceCursor): void {
    this.#db.prepare(`
      INSERT INTO host_device_cursors (org_id, user_id, device_id, seq, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (org_id, user_id, device_id) DO UPDATE SET
        seq = MAX(host_device_cursors.seq, excluded.seq),
        updated_at = excluded.updated_at;
    `).run(cursor.orgId, cursor.userId, cursor.deviceId, cursor.seq, cursor.updatedAt);
  }

  listAllDeviceCursors(): readonly ConversationDeviceCursor[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_device_cursors ORDER BY org_id ASC, user_id ASC, device_id ASC;
    `).all() as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      orgId: String(row.org_id) as OrgId,
      userId: String(row.user_id) as UserId,
      deviceId: String(row.device_id),
      seq: Number(row.seq),
      updatedAt: Number(row.updated_at),
    }));
  }

  saveMessageIndex(message: ServerMessageRecord): void {
    this.#db.prepare(`
      INSERT INTO host_message_index (
        org_id, conversation_id, message_id, thread_id, author_type,
        author_id, mentioned_user_ids_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, conversation_id, message_id) DO UPDATE SET
        thread_id = excluded.thread_id,
        author_type = excluded.author_type,
        author_id = excluded.author_id,
        mentioned_user_ids_json = excluded.mentioned_user_ids_json,
        created_at = excluded.created_at;
    `).run(
      message.orgId,
      message.conversationId,
      message.id,
      message.threadId,
      message.authorType,
      message.authorId,
      JSON.stringify(message.mentionedUserIds ?? []),
      message.createdAt,
    );
  }

  listAllMessageIndex(): readonly ServerMessageRecord[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_message_index ORDER BY org_id ASC, conversation_id ASC, created_at ASC, message_id ASC;
    `).all() as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.message_id) as MessageId,
      orgId: String(row.org_id) as OrgId,
      conversationId: String(row.conversation_id) as ConversationId,
      threadId: row.thread_id === null || row.thread_id === undefined
        ? null
        : (String(row.thread_id) as MessageId),
      authorType: String(row.author_type) as ServerMessageRecord['authorType'],
      authorId: String(row.author_id),
      createdAt: Number(row.created_at),
      mentionedUserIds: JSON.parse(String(row.mentioned_user_ids_json)) as readonly string[],
    }));
  }

  deleteMessageIndex(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): void {
    this.#db.prepare(`
      DELETE FROM host_message_index
      WHERE org_id = ? AND conversation_id = ? AND message_id = ?;
    `).run(orgId, conversationId, messageId);
  }

  getSubmission(orgId: OrgId, userId: UserId, clientId: ClientId): HostStoredSubmission | null {
    const row = this.#db.prepare(`
      SELECT * FROM host_submissions WHERE org_id = ? AND user_id = ? AND client_id = ?;
    `).get(orgId, userId, clientId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      orgId: String(row.org_id) as OrgId,
      userId: String(row.user_id) as UserId,
      clientId: String(row.client_id) as ClientId,
      fingerprint: String(row.fingerprint),
      state: String(row.state) as HostStoredSubmission['state'],
      ...(row.result_json !== null && row.result_json !== undefined
        ? { result: JSON.parse(String(row.result_json)) as unknown }
        : {}),
      ...(row.error_message !== null && row.error_message !== undefined
        ? { errorMessage: String(row.error_message) }
        : {}),
      updatedAt: Number(row.updated_at),
    };
  }

  saveSubmission(record: HostStoredSubmission): void {
    this.#db.prepare(`
      INSERT INTO host_submissions (
        org_id, user_id, client_id, fingerprint, state, result_json, error_message, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, user_id, client_id) DO UPDATE SET
        state = excluded.state,
        result_json = excluded.result_json,
        error_message = excluded.error_message,
        updated_at = excluded.updated_at;
    `).run(
      record.orgId,
      record.userId,
      record.clientId,
      record.fingerprint,
      record.state,
      record.result === undefined ? null : JSON.stringify(record.result),
      record.errorMessage ?? null,
      record.updatedAt,
    );
  }

  deleteSubmission(orgId: OrgId, userId: UserId, clientId: ClientId): void {
    this.#db.prepare(
      'DELETE FROM host_submissions WHERE org_id = ? AND user_id = ? AND client_id = ?;',
    ).run(orgId, userId, clientId);
  }

  appendAudit(event: ConversationAuditEvent): void {
    this.#db.prepare(`
      INSERT INTO host_audit (id, org_id, conversation_id, actor_user_id, action, detail_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run(
      event.id,
      event.orgId,
      event.conversationId,
      event.actorUserId,
      event.action,
      JSON.stringify(event.detail),
      event.createdAt,
    );
  }

  listAudit(orgId: OrgId, conversationId: ConversationId): readonly ConversationAuditEvent[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_audit WHERE org_id = ? AND conversation_id = ? ORDER BY created_at ASC;
    `).all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      orgId: String(row.org_id) as OrgId,
      conversationId: String(row.conversation_id) as ConversationId,
      actorUserId: String(row.actor_user_id) as UserId,
      action: String(row.action) as ConversationAuditEvent['action'],
      detail: JSON.parse(String(row.detail_json)) as Record<string, unknown>,
      createdAt: Number(row.created_at),
    }));
  }

  saveApproval(record: ConversationApprovalRecord): void {
    this.#db.prepare(`
      INSERT INTO host_approvals (
        id, org_id, conversation_id, message_id, action, action_payload_json,
        requested_by, requested_to, status, human_waiting, execution_status,
        execution_error, expires_at, created_at, decided_at, decided_by, executed_at, revision
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        status = excluded.status,
        human_waiting = excluded.human_waiting,
        execution_status = excluded.execution_status,
        execution_error = excluded.execution_error,
        decided_at = excluded.decided_at,
        decided_by = excluded.decided_by,
        executed_at = excluded.executed_at,
        revision = excluded.revision;
    `).run(
      record.id,
      record.orgId,
      record.conversationId,
      record.messageId,
      record.action,
      JSON.stringify(record.actionPayload ?? {}),
      record.requestedBy,
      record.requestedTo,
      record.status,
      record.humanWaiting ? 1 : 0,
      record.executionStatus,
      record.executionError ?? null,
      record.expiresAt,
      record.createdAt,
      record.decidedAt,
      record.decidedBy,
      record.executedAt,
      record.revision ?? 1,
    );
  }

  getApproval(id: string): ConversationApprovalRecord | null {
    const row = this.#db
      .prepare('SELECT * FROM host_approvals WHERE id = ?;')
      .get(id) as Record<string, unknown> | undefined;
    return row ? approvalFromRow(row) : null;
  }

  listApprovals(orgId: OrgId, conversationId: ConversationId): readonly ConversationApprovalRecord[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_approvals WHERE org_id = ? AND conversation_id = ? ORDER BY created_at DESC;
    `).all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map(approvalFromRow);
  }

  appendApprovalAudit(entry: ApprovalAuditEntry): void {
    this.#db.prepare(`
      INSERT OR IGNORE INTO host_approval_audit (id, approval_id, org_id, conversation_id, actor_user_id, event, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run(
      entry.id,
      entry.approvalId,
      entry.orgId,
      entry.conversationId,
      entry.actorUserId,
      entry.event,
      entry.createdAt,
    );
  }

  listApprovalAudit(approvalId: string): readonly ApprovalAuditEntry[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_approval_audit WHERE approval_id = ? ORDER BY created_at ASC;
    `).all(approvalId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      approvalId: String(row.approval_id),
      orgId: String(row.org_id) as OrgId,
      conversationId: String(row.conversation_id) as ConversationId,
      actorUserId: String(row.actor_user_id),
      event: String(row.event) as ApprovalAuditEntry['event'],
      createdAt: Number(row.created_at),
    }));
  }

  exportApprovalsSnapshot(): {
    readonly approvals: readonly ConversationApprovalRecord[];
    readonly audit: readonly ApprovalAuditEntry[];
  } {
    const approvalRows = this.#db
      .prepare('SELECT * FROM host_approvals ORDER BY created_at ASC;')
      .all() as unknown as Record<string, unknown>[];
    const auditRows = this.#db
      .prepare('SELECT * FROM host_approval_audit ORDER BY created_at ASC;')
      .all() as unknown as Record<string, unknown>[];
    return {
      approvals: approvalRows.map(approvalFromRow),
      audit: auditRows.map((row) => ({
        id: String(row.id),
        approvalId: String(row.approval_id),
        orgId: String(row.org_id) as OrgId,
        conversationId: String(row.conversation_id) as ConversationId,
        actorUserId: String(row.actor_user_id),
        event: String(row.event) as ApprovalAuditEntry['event'],
        createdAt: Number(row.created_at),
      })),
    };
  }

  saveThreadMessage(message: ThreadMessage): void {
    this.#db.prepare(`
      INSERT INTO host_thread_messages (
        org_id, conversation_id, message_id, root_message_id, author_type,
        author_id, body, mentions_json, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, conversation_id, message_id) DO UPDATE SET
        body = excluded.body,
        mentions_json = excluded.mentions_json,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at;
    `).run(
      message.orgId,
      message.conversationId,
      message.id,
      message.rootMessageId,
      message.authorType,
      message.authorId,
      message.body,
      JSON.stringify(message.mentions),
      message.metadata ? JSON.stringify(message.metadata) : null,
      message.createdAt,
      message.updatedAt ?? null,
    );
  }

  listAllThreadMessages(): readonly ThreadMessage[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_thread_messages
      ORDER BY org_id ASC, conversation_id ASC, created_at ASC, message_id ASC;
    `).all() as unknown as Record<string, unknown>[];
    return rows.map((row) => this.#threadMessageFromRow(row));
  }

  getThreadMessage(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): ThreadMessage | null {
    const row = this.#db.prepare(`
      SELECT * FROM host_thread_messages
      WHERE org_id = ? AND conversation_id = ? AND message_id = ?;
    `).get(orgId, conversationId, messageId) as Record<string, unknown> | undefined;
    return row ? this.#threadMessageFromRow(row) : null;
  }

  listThreadMessages(
    orgId: OrgId,
    conversationId: ConversationId,
  ): readonly ThreadMessage[] {
    const rows = this.#db.prepare(`
      SELECT * FROM host_thread_messages
      WHERE org_id = ? AND conversation_id = ?
      ORDER BY created_at ASC, message_id ASC;
    `).all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map((row) => this.#threadMessageFromRow(row));
  }

  #threadMessageFromRow(row: Record<string, unknown>): ThreadMessage {
    return {
      id: String(row.message_id) as MessageId,
      orgId: String(row.org_id) as OrgId,
      conversationId: String(row.conversation_id) as ConversationId,
      rootMessageId: row.root_message_id === null || row.root_message_id === undefined
        ? null
        : (String(row.root_message_id) as MessageId),
      authorType: String(row.author_type) as ThreadMessage['authorType'],
      authorId: String(row.author_id),
      body: String(row.body),
      mentions: JSON.parse(String(row.mentions_json)) as ThreadMessage['mentions'],
      ...(row.metadata_json === null || row.metadata_json === undefined
        ? {}
        : { metadata: JSON.parse(String(row.metadata_json)) as Readonly<Record<string, unknown>> }),
      createdAt: Number(row.created_at),
      ...(row.updated_at === null || row.updated_at === undefined
        ? {}
        : { updatedAt: Number(row.updated_at) }),
    };
  }

  deleteThreadMessage(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): boolean {
    const res = this.#db.prepare(`
      DELETE FROM host_thread_messages
      WHERE org_id = ? AND conversation_id = ? AND message_id = ?;
    `).run(orgId, conversationId, messageId);
    return Number(res.changes) > 0;
  }

  deleteThreadReplies(
    orgId: OrgId,
    conversationId: ConversationId,
    rootMessageId: MessageId,
  ): readonly MessageId[] {
    const rows = this.#db.prepare(`
      SELECT message_id FROM host_thread_messages
      WHERE org_id = ? AND conversation_id = ? AND root_message_id = ?;
    `).all(orgId, conversationId, rootMessageId) as unknown as Record<string, unknown>[];
    const ids = rows.map((row) => String(row.message_id) as MessageId);
    this.#db.prepare(`
      DELETE FROM host_thread_messages
      WHERE org_id = ? AND conversation_id = ? AND root_message_id = ?;
    `).run(orgId, conversationId, rootMessageId);
    return ids;
  }

  deleteMentionNotificationsForMessage(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): void {
    this.#db.prepare(`
      DELETE FROM host_mention_notifications
      WHERE org_id = ? AND conversation_id = ? AND message_id = ?;
    `).run(orgId, conversationId, messageId);
  }

  deleteReactionsForMessage(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): void {
    this.#db.prepare(`
      DELETE FROM host_message_reactions
      WHERE org_id = ? AND conversation_id = ? AND message_id = ?;
    `).run(orgId, conversationId, messageId);
  }

  deleteFollowsForThread(
    orgId: OrgId,
    conversationId: ConversationId,
    threadId: MessageId,
  ): void {
    this.#db.prepare(`
      DELETE FROM host_follows
      WHERE org_id = ? AND conversation_id = ? AND thread_id = ?;
    `).run(orgId, conversationId, threadId);
  }

  toggleMessageReaction(input: {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly userId: UserId;
    readonly emoji: string;
    readonly createdAt: number;
  }): boolean {
    const existing = this.#db
      .prepare(
        `SELECT 1 FROM host_message_reactions
         WHERE org_id = ? AND conversation_id = ? AND message_id = ? AND user_id = ? AND emoji = ?;`,
      )
      .get(input.orgId, input.conversationId, input.messageId, input.userId, input.emoji);
    if (existing) {
      this.#db
        .prepare(
          `DELETE FROM host_message_reactions
           WHERE org_id = ? AND conversation_id = ? AND message_id = ? AND user_id = ? AND emoji = ?;`,
        )
        .run(input.orgId, input.conversationId, input.messageId, input.userId, input.emoji);
      return false;
    }
    this.#db
      .prepare(
        `INSERT INTO host_message_reactions (org_id, conversation_id, message_id, user_id, emoji, created_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
      )
      .run(
        input.orgId,
        input.conversationId,
        input.messageId,
        input.userId,
        input.emoji,
        input.createdAt,
      );
    return true;
  }

  listMessageReactions(
    orgId: OrgId,
    conversationId: ConversationId,
  ): readonly {
    readonly messageId: MessageId;
    readonly userId: UserId;
    readonly emoji: string;
  }[] {
    const rows = this.#db
      .prepare(
        `SELECT message_id, user_id, emoji
         FROM host_message_reactions
         WHERE org_id = ? AND conversation_id = ?
         ORDER BY created_at ASC;`,
      )
      .all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      messageId: String(row.message_id) as MessageId,
      userId: String(row.user_id) as UserId,
      emoji: String(row.emoji),
    }));
  }

  upsertPin(pin: {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly pinnedBy: UserId;
    readonly pinnedAt: number;
  }): void {
    this.#db
      .prepare(
        `INSERT OR IGNORE INTO host_pins (org_id, conversation_id, message_id, pinned_by, pinned_at)
         VALUES (?, ?, ?, ?, ?);`,
      )
      .run(pin.orgId, pin.conversationId, pin.messageId, pin.pinnedBy, pin.pinnedAt);
  }

  deletePin(orgId: OrgId, conversationId: ConversationId, messageId: MessageId): boolean {
    const res = this.#db
      .prepare(`DELETE FROM host_pins WHERE org_id = ? AND conversation_id = ? AND message_id = ?;`)
      .run(orgId, conversationId, messageId);
    return Number(res.changes) > 0;
  }

  listPins(
    orgId: OrgId,
    conversationId: ConversationId,
  ): readonly {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly pinnedBy: UserId;
    readonly pinnedAt: number;
  }[] {
    const rows = this.#db
      .prepare(
        `SELECT org_id, conversation_id, message_id, pinned_by, pinned_at
         FROM host_pins
         WHERE org_id = ? AND conversation_id = ?
         ORDER BY pinned_at DESC;`,
      )
      .all(orgId, conversationId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      orgId: String(row.org_id) as OrgId,
      conversationId: String(row.conversation_id) as ConversationId,
      messageId: String(row.message_id) as MessageId,
      pinnedBy: String(row.pinned_by) as UserId,
      pinnedAt: Number(row.pinned_at),
    }));
  }

  upsertFollow(follow: {
    readonly orgId: OrgId;
    readonly userId: UserId;
    readonly conversationId: ConversationId;
    readonly threadId: MessageId | null;
    readonly followedAt: number;
  }): void {
    this.#db
      .prepare(
        `INSERT OR IGNORE INTO host_follows (org_id, user_id, conversation_id, thread_key, thread_id, followed_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
      )
      .run(
        follow.orgId,
        follow.userId,
        follow.conversationId,
        follow.threadId ?? 'channel',
        follow.threadId,
        follow.followedAt,
      );
  }

  deleteFollow(
    orgId: OrgId,
    userId: UserId,
    conversationId: ConversationId,
    threadId: MessageId | null,
  ): boolean {
    const res = this.#db
      .prepare(
        `DELETE FROM host_follows
         WHERE org_id = ? AND user_id = ? AND conversation_id = ? AND thread_key = ?;`,
      )
      .run(orgId, userId, conversationId, threadId ?? 'channel');
    return Number(res.changes) > 0;
  }

  listFollows(
    orgId: OrgId,
    userId: UserId,
  ): readonly {
    readonly orgId: OrgId;
    readonly userId: UserId;
    readonly conversationId: ConversationId;
    readonly threadId: MessageId | null;
    readonly followedAt: number;
  }[] {
    const rows = this.#db
      .prepare(
        `SELECT org_id, user_id, conversation_id, thread_id, followed_at
         FROM host_follows
         WHERE org_id = ? AND user_id = ?
         ORDER BY followed_at DESC;`,
      )
      .all(orgId, userId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      orgId: String(row.org_id) as OrgId,
      userId: String(row.user_id) as UserId,
      conversationId: String(row.conversation_id) as ConversationId,
      threadId: row.thread_id === null || row.thread_id === undefined ? null : (String(row.thread_id) as MessageId),
      followedAt: Number(row.followed_at),
    }));
  }

  upsertMentionNotification(notif: {
    readonly id: string;
    readonly orgId: OrgId;
    readonly userId: UserId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly threadId: MessageId | null;
    readonly authorId: string;
    readonly read: boolean;
    readonly createdAt: number;
  }): void {
    this.#db
      .prepare(
        `INSERT OR REPLACE INTO host_mention_notifications
         (id, org_id, user_id, conversation_id, message_id, thread_id, author_id, read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        notif.id,
        notif.orgId,
        notif.userId,
        notif.conversationId,
        notif.messageId,
        notif.threadId,
        notif.authorId,
        notif.read ? 1 : 0,
        notif.createdAt,
      );
  }

  listMentionNotifications(
    orgId: OrgId,
    userId: UserId,
    unreadOnly = false,
  ): readonly {
    readonly id: string;
    readonly orgId: OrgId;
    readonly userId: UserId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly threadId: MessageId | null;
    readonly authorId: string;
    readonly read: boolean;
    readonly createdAt: number;
  }[] {
    const rows = this.#db
      .prepare(
        `SELECT id, org_id, user_id, conversation_id, message_id, thread_id, author_id, read, created_at
         FROM host_mention_notifications
         WHERE org_id = ? AND user_id = ? ${unreadOnly ? 'AND read = 0' : ''}
         ORDER BY created_at DESC;`,
      )
      .all(orgId, userId) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      orgId: String(row.org_id) as OrgId,
      userId: String(row.user_id) as UserId,
      conversationId: String(row.conversation_id) as ConversationId,
      messageId: String(row.message_id) as MessageId,
      threadId: row.thread_id === null || row.thread_id === undefined ? null : (String(row.thread_id) as MessageId),
      authorId: String(row.author_id),
      read: Number(row.read) === 1,
      createdAt: Number(row.created_at),
    }));
  }

  markMentionNotificationRead(orgId: OrgId, userId: UserId, notificationId: string): boolean {
    const res = this.#db
      .prepare(
        `UPDATE host_mention_notifications SET read = 1
         WHERE id = ? AND org_id = ? AND user_id = ?;`,
      )
      .run(notificationId, orgId, userId);
    return Number(res.changes) > 0;
  }
}

function channelFromRow(row: Record<string, unknown>): Channel {
  const rawView = typeof row.default_view === 'string' ? row.default_view : 'stream';
  const defaultView: ChannelViewMode =
    rawView === 'gallery' || rawView === 'topics' ? rawView : 'stream';
  return {
    id: String(row.id) as ConversationId,
    orgId: String(row.org_id) as OrgId,
    backend: 'gateway',
    kind: String(row.kind) as Channel['kind'],
    name: String(row.name),
    visibility: String(row.visibility) as ChannelVisibility,
    ...(row.topic !== null && row.topic !== undefined ? { topic: String(row.topic) } : {}),
    ...(row.category_id !== null && row.category_id !== undefined ? { categoryId: String(row.category_id) } : {}),
    ...(row.icon !== null && row.icon !== undefined ? { icon: String(row.icon) } : {}),
    ...(row.color !== null && row.color !== undefined ? { color: String(row.color) } : {}),
    defaultView,
    position: typeof row.position === 'number' ? row.position : 0,
    syncPermissions: row.sync_permissions === null || row.sync_permissions === undefined ? true : Number(row.sync_permissions) === 1,
    slowmodeSeconds: typeof row.slowmode_seconds === 'number' ? row.slowmode_seconds : 0,
    ...(row.archived_at !== null && row.archived_at !== undefined ? { archivedAt: Number(row.archived_at) } : {}),
    audienceRoleIds: JSON.parse(String(row.audience_role_ids_json)) as string[],
    ...(row.dm_key !== null && row.dm_key !== undefined ? { dmKey: String(row.dm_key) } : {}),
    memberSessionIds: JSON.parse(String(row.member_session_ids_json)) as SessionId[],
    createdByUserId: String(row.created_by_user_id) as UserId,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function categoryFromRow(row: Record<string, unknown>): ConversationCategory {
  return {
    id: String(row.id),
    orgId: String(row.org_id) as OrgId,
    name: String(row.name),
    icon: row.icon === null || row.icon === undefined ? null : String(row.icon),
    color: row.color === null || row.color === undefined ? null : String(row.color),
    position: typeof row.position === 'number' ? row.position : 0,
    ...(row.default_visibility !== null && row.default_visibility !== undefined
      ? { defaultVisibility: String(row.default_visibility) as ChannelVisibility }
      : {}),
    audienceRoleIds: JSON.parse(String(row.audience_role_ids_json ?? '[]')) as string[],
    collapsedDefault: Number(row.collapsed_default ?? 0) === 1,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function memberFromRow(row: Record<string, unknown>): ConversationMember {
  return {
    conversationId: String(row.conversation_id) as ConversationId,
    orgId: String(row.org_id) as OrgId,
    memberType: String(row.member_type) as ConversationMemberType,
    memberId: String(row.member_id),
    role: String(row.role) as ConversationMemberRole,
    ...(row.auto_reply !== null && row.auto_reply !== undefined ? { autoReply: Number(row.auto_reply) === 1 } : {}),
    joinedAt: Number(row.joined_at),
    leftAt: row.left_at === null || row.left_at === undefined ? null : Number(row.left_at),
  };
}

function channelReadFromRow(row: Record<string, unknown>): ChannelReads {
  return {
    orgId: String(row.org_id) as OrgId,
    channelId: String(row.conversation_id) as ConversationId,
    userId: String(row.user_id) as UserId,
    lastReadMessageId:
      row.last_read_message_id === null || row.last_read_message_id === undefined
        ? null
        : (String(row.last_read_message_id) as MessageId),
    lastReadAt:
      row.last_read_at === null || row.last_read_at === undefined ? null : Number(row.last_read_at),
    muted: Number(row.muted) === 1,
    updatedAt: Number(row.updated_at),
  };
}

function threadReadFromRow(row: Record<string, unknown>): ThreadReads {
  return {
    orgId: String(row.org_id) as OrgId,
    channelId: String(row.conversation_id) as ConversationId,
    threadId: String(row.thread_id) as MessageId,
    userId: String(row.user_id) as UserId,
    lastReadMessageId:
      row.last_read_message_id === null || row.last_read_message_id === undefined
        ? null
        : (String(row.last_read_message_id) as MessageId),
    lastReadAt:
      row.last_read_at === null || row.last_read_at === undefined ? null : Number(row.last_read_at),
    updatedAt: Number(row.updated_at),
  };
}

function presenceFromRow(row: Record<string, unknown>): Presence {
  return {
    orgId: String(row.org_id) as OrgId,
    subject: {
      type: String(row.subject_type) === 'agent' ? 'agent' : 'person',
      id: String(row.subject_id),
    },
    status: String(row.status) as Presence['status'],
    lastSeenAt: Number(row.last_seen_at),
    updatedAt: Number(row.updated_at),
  };
}

function approvalFromRow(row: Record<string, unknown>): ConversationApprovalRecord {
  return {
    id: String(row.id),
    orgId: String(row.org_id) as OrgId,
    conversationId: String(row.conversation_id) as ConversationId,
    messageId: String(row.message_id) as MessageId,
    action: String(row.action),
    actionPayload: JSON.parse(String(row.action_payload_json)) as Readonly<Record<string, unknown>>,
    requestedBy: String(row.requested_by),
    requestedTo: String(row.requested_to) as UserId,
    status: String(row.status) as ConversationApprovalStatus,
    humanWaiting: Number(row.human_waiting) === 1,
    executionStatus: String(row.execution_status ?? 'not_started') as ConversationApprovalRecord['executionStatus'],
    executionError: row.execution_error === null || row.execution_error === undefined ? null : String(row.execution_error),
    expiresAt: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
    createdAt: Number(row.created_at),
    decidedAt: row.decided_at === null || row.decided_at === undefined ? null : Number(row.decided_at),
    decidedBy: row.decided_by === null || row.decided_by === undefined ? null : (String(row.decided_by) as UserId),
    executedAt: row.executed_at === null || row.executed_at === undefined ? null : Number(row.executed_at),
    revision: row.revision === null || row.revision === undefined ? 1 : Number(row.revision),
  };
}
