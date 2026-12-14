import fs from 'fs';
import path from 'path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { v4 as randomUUID } from 'uuid';
import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { logger } from '../../../../logger.js';
import type { ApprovalChoice, GrantScope } from '../../../../contracts/approval/UnifiedApprovalContract.js';
import { parseApprovalLeaseEndpoint, type ApprovalLease, type ApprovalLeaseRiskClass } from '../../approval-leases/ApprovalLeaseTypes.js';
import type {
  PersistedGrantRecord,
  SaveGrantInput,
  FindActiveGrantQuery,
  ListGrantsFilter,
  RevokeNamespaceResult,
  IGrantVaultStore,
} from '../../../../contracts/approval/GrantVaultContract.js';

export type {
  PersistedGrantRecord,
  SaveGrantInput,
  FindActiveGrantQuery,
  ListGrantsFilter,
  RevokeNamespaceResult,
  IGrantVaultStore,
};

export interface GrantVaultSqliteStoreOptions {
  readonly db?: SQLiteDatabase;
  readonly dbPath?: string;
  readonly now?: () => Date;
}

interface GrantRow {
  grant_id: string;
  namespace: string;
  action_name: string;
  scope: string;
  choice: string;
  session_id: string | null;
  profile_id: string;
  workspace_id: string | null;
  subject_id: string | null;
  source_id: string | null;
  risk_tier: string | null;
  granted_by: string;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  receipt_id: string | null;
  metadata_json: string;
}

interface LeaseRow {
  lease_id: string;
  namespace: string;
  subject_id: string;
  workspace_id: string;
  channel_id: string | null;
  tool_qualified_name: string;
  tool_fingerprint: string;
  risk_class_at_grant: string;
  allowed_operations_json: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  grant_reason: string;
  grant_source: string;
  audit_correlation_id: string;
  endpoint: string | null;
}

export class GrantVaultSqliteStore implements IGrantVaultStore {
  private static defaultStore: GrantVaultSqliteStore | null = null;
  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;
  private readonly now: () => Date;

  constructor(options: GrantVaultSqliteStoreOptions = {}) {
    this.now = options.now ?? (() => new Date());
    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else if (options.dbPath) {
      if (options.dbPath !== ':memory:') {
        const dir = path.dirname(options.dbPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      }
      this.db = new DatabaseLib(options.dbPath);
      this.db.pragma('busy_timeout = 5000');
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('foreign_keys = ON');
      this.ownsDb = true;
    } else {
      this.db = Database.getInstanceSync().getRawDb();
      this.ownsDb = false;
    }
    GrantVaultSqliteStore.ensureSchema(this.db);
  }

  public static ensureSchema(db: SQLiteDatabase): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS grants (
        grant_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        action_name TEXT NOT NULL,
        scope TEXT NOT NULL,
        choice TEXT NOT NULL,
        session_id TEXT,
        profile_id TEXT NOT NULL DEFAULT 'default',
        workspace_id TEXT,
        subject_id TEXT,
        source_id TEXT,
        risk_tier TEXT,
        granted_by TEXT NOT NULL,
        granted_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT,
        revoke_reason TEXT,
        receipt_id TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX IF NOT EXISTS idx_grants_namespace ON grants(namespace);
      CREATE INDEX IF NOT EXISTS idx_grants_action_scope ON grants(action_name, scope, revoked_at);

      CREATE TABLE IF NOT EXISTS leases (
        lease_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        channel_id TEXT,
        tool_qualified_name TEXT NOT NULL,
        tool_fingerprint TEXT NOT NULL,
        risk_class_at_grant TEXT NOT NULL,
        allowed_operations_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        grant_reason TEXT NOT NULL,
        grant_source TEXT NOT NULL,
        audit_correlation_id TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_leases_lookup ON leases(subject_id, tool_qualified_name, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_leases_namespace ON leases(namespace);
    `);

    // Additive lease endpoint scope (security audit fix): existing
    // databases gain the nullable column; an absent endpoint keeps
    // today's tool+workspace lease semantics.
    const leaseColumns = db.prepare('PRAGMA table_info(leases)').all() as Array<{ name: string }>;
    if (!leaseColumns.some((column) => column.name === 'endpoint')) {
      db.exec('ALTER TABLE leases ADD COLUMN endpoint TEXT');
    }
  }

  public static isTestEnvironment(): boolean {
    return process.env.NODE_ENV === 'test';
  }

  public static getDefaultStore(): GrantVaultSqliteStore {
    if (!GrantVaultSqliteStore.defaultStore) {
      if (GrantVaultSqliteStore.isTestEnvironment()) {
        GrantVaultSqliteStore.defaultStore = new GrantVaultSqliteStore({ dbPath: ':memory:' });
      } else {
        GrantVaultSqliteStore.defaultStore = new GrantVaultSqliteStore();
      }
    }
    return GrantVaultSqliteStore.defaultStore;
  }

  public static setDefaultStore(store: GrantVaultSqliteStore | null): void {
    GrantVaultSqliteStore.defaultStore = store;
  }

  public static resetDefaultStore(): void {
    if (GrantVaultSqliteStore.defaultStore) {
      if (GrantVaultSqliteStore.defaultStore.ownsDb) {
        try {
          GrantVaultSqliteStore.defaultStore.close();
        } catch (error: unknown) {
          const err = error instanceof Error ? error : new Error(String(error));
          logger.warn('Failed to close default store during reset', { error: err.message });
        }
      }
      GrantVaultSqliteStore.defaultStore = null;
    }
  }

  public static createIsolatedTestStore(): GrantVaultSqliteStore {
    return new GrantVaultSqliteStore({ dbPath: ':memory:' });
  }

  public static createLease(lease: ApprovalLease): void {
    GrantVaultSqliteStore.getDefaultStore().createLease(lease);
  }

  public static getLease(leaseId: string): ApprovalLease | undefined {
    return GrantVaultSqliteStore.getDefaultStore().getLease(leaseId);
  }

  public static revokeLease(leaseId: string, revokedAt: string): void {
    GrantVaultSqliteStore.getDefaultStore().revokeLease(leaseId, revokedAt);
  }

  public static findLeaseForSubjectToolWorkspace(
    subjectId: string,
    toolQualifiedName: string,
    workspaceId: string,
  ): ApprovalLease[] {
    return GrantVaultSqliteStore.getDefaultStore().findLeaseForSubjectToolWorkspace(
      subjectId,
      toolQualifiedName,
      workspaceId,
    );
  }

  public static listActiveLeases(nowIso?: string): ApprovalLease[] {
    return GrantVaultSqliteStore.getDefaultStore().listActiveLeases(nowIso);
  }

  public static findLeasesForTool(toolQualifiedName: string): ApprovalLease[] {
    return GrantVaultSqliteStore.getDefaultStore().findLeasesForTool(toolQualifiedName);
  }

  public static clearForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('clearForTests is only allowed in test environment');
    }
    GrantVaultSqliteStore.getDefaultStore().clearForTests();
  }

  public saveGrant(input: SaveGrantInput): PersistedGrantRecord {
    const grantId = input.grantId?.trim() || `grant-${randomUUID()}`;
    const actionName = input.actionName.trim();
    const namespace = (input.namespace?.trim() || actionName).toLowerCase();
    const grantedAt = input.grantedAt || this.now().toISOString();
    const choice: ApprovalChoice = input.choice ?? 'allow';
    const profileId = (input.profileId?.trim() || 'default').toLowerCase();
    const metadata = input.metadata ?? {};

    this.db.prepare(`
      INSERT OR REPLACE INTO grants (
        grant_id, namespace, action_name, scope, choice, session_id, profile_id,
        workspace_id, subject_id, source_id, risk_tier, granted_by, granted_at,
        expires_at, revoked_at, revoke_reason, receipt_id, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
    `).run(
      grantId,
      namespace,
      actionName,
      input.scope,
      choice,
      input.sessionId ?? null,
      profileId,
      input.workspaceId ?? null,
      input.subjectId ?? null,
      input.sourceId ?? null,
      input.riskTier ?? null,
      input.grantedBy,
      grantedAt,
      input.expiresAt ?? null,
      input.receiptId ?? null,
      JSON.stringify(metadata),
    );

    return {
      grantId,
      namespace,
      actionName,
      scope: input.scope,
      choice,
      sessionId: input.sessionId ?? null,
      profileId,
      workspaceId: input.workspaceId ?? null,
      subjectId: input.subjectId ?? null,
      sourceId: input.sourceId ?? null,
      riskTier: input.riskTier ?? null,
      grantedBy: input.grantedBy,
      grantedAt,
      expiresAt: input.expiresAt ?? null,
      revokedAt: null,
      revokeReason: null,
      receiptId: input.receiptId ?? null,
      metadata,
    };
  }

  public getGrant(grantId: string): PersistedGrantRecord | null {
    const row = this.db.prepare(`SELECT * FROM grants WHERE grant_id = ?`).get(grantId.trim()) as GrantRow | undefined;
    return row ? this.mapGrantRow(row) : null;
  }

  public findActiveGrant(query: FindActiveGrantQuery): PersistedGrantRecord | null {
    const nowIso = query.nowIso ?? this.now().toISOString();
    const normAction = query.actionName.trim().toLowerCase();
    const normProfile = (query.profileId?.trim() || 'default').toLowerCase();

    const rows = this.db.prepare(`
      SELECT * FROM grants
      WHERE revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY granted_at DESC
    `).all(nowIso) as GrantRow[];

    for (const row of rows) {
      const grant = this.mapGrantRow(row);
      const matchesAction =
        grant.actionName.toLowerCase() === normAction ||
        grant.namespace.toLowerCase() === normAction ||
        this.matchesWildcardNamespace(grant.namespace, normAction);
      if (!matchesAction) {
        continue;
      }

      if (query.strictProfileMatch) {
        if (grant.profileId && grant.profileId.toLowerCase() !== normProfile) {
          continue;
        }
      } else if (
        grant.profileId &&
        grant.profileId.toLowerCase() !== 'default' &&
        normProfile !== 'default' &&
        grant.profileId.toLowerCase() !== normProfile
      ) {
        continue;
      }

      if (grant.scope === 'always' || grant.scope === 'duration') {
        return grant;
      }

      if (grant.scope === 'session') {
        if (query.requireSessionMatch) {
          if (grant.sessionId === query.sessionId) {
            return grant;
          }
        } else {
          if (query.sessionId && grant.sessionId === query.sessionId) {
            return grant;
          }
          if (!query.sessionId || !grant.sessionId || grant.sessionId === 'global') {
            return grant;
          }
        }
      }
    }

    return null;
  }

  public listActiveGrants(filter: ListGrantsFilter = {}): PersistedGrantRecord[] {
    const nowIso = filter.nowIso ?? this.now().toISOString();
    const rows = this.db.prepare(`
      SELECT * FROM grants
      WHERE revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY granted_at ASC
    `).all(nowIso) as GrantRow[];

    return rows
      .map((r) => this.mapGrantRow(r))
      .filter((grant) => {
        if (filter.namespacePrefix) {
          if (!this.matchesRevokePrefixPattern(filter.namespacePrefix, grant.namespace, grant.actionName)) {
            return false;
          }
        }
        if (filter.sessionId && grant.scope === 'session' && grant.sessionId && grant.sessionId !== filter.sessionId) {
          return false;
        }
        if (filter.profileId && grant.profileId !== 'default' && grant.profileId.toLowerCase() !== filter.profileId.toLowerCase()) {
          return false;
        }
        return true;
      });
  }

  public listAllGrants(filter: ListGrantsFilter = {}): PersistedGrantRecord[] {
    const rows = this.db.prepare(`SELECT * FROM grants ORDER BY granted_at ASC`).all() as GrantRow[];
    return rows
      .map((r) => this.mapGrantRow(r))
      .filter((grant) => {
        if (filter.namespacePrefix) {
          if (!this.matchesRevokePrefixPattern(filter.namespacePrefix, grant.namespace, grant.actionName)) {
            return false;
          }
        }
        return true;
      });
  }

  public revokeGrant(grantId: string, reason = 'Revoked by operator', revokedAtIso?: string): boolean {
    const timestamp = revokedAtIso ?? this.now().toISOString();
    const result = this.db.prepare(`
      UPDATE grants
      SET revoked_at = ?, revoke_reason = ?
      WHERE grant_id = ? AND revoked_at IS NULL
    `).run(timestamp, reason, grantId.trim());
    return result.changes > 0;
  }

  public revokeNamespace(
    namespacePattern: string,
    reason = 'Cascading namespace revocation',
    revokedAtIso?: string,
  ): RevokeNamespaceResult {
    const timestamp = revokedAtIso ?? this.now().toISOString();

    const activeGrants = this.db.prepare(`SELECT * FROM grants WHERE revoked_at IS NULL`).all() as GrantRow[];
    const activeLeases = this.db.prepare(`SELECT * FROM leases WHERE revoked_at IS NULL`).all() as LeaseRow[];

    const grantIdsToRevoke = activeGrants
      .filter((g) => this.matchesRevokePrefixPattern(namespacePattern, g.namespace, g.action_name))
      .map((g) => g.grant_id);

    const leaseIdsToRevoke = activeLeases
      .filter((l) => this.matchesRevokePrefixPattern(namespacePattern, l.namespace, l.tool_qualified_name))
      .map((l) => l.lease_id);

    const runCascade = this.db.transaction(() => {
      const revokeGrantStmt = this.db.prepare(`
        UPDATE grants SET revoked_at = ?, revoke_reason = ? WHERE grant_id = ?
      `);
      for (const id of grantIdsToRevoke) {
        revokeGrantStmt.run(timestamp, reason, id);
      }

      const revokeLeaseStmt = this.db.prepare(`
        UPDATE leases SET revoked_at = ? WHERE lease_id = ?
      `);
      for (const id of leaseIdsToRevoke) {
        revokeLeaseStmt.run(timestamp, id);
      }
    });

    runCascade();

    return {
      namespacePattern,
      revokedGrantIds: grantIdsToRevoke,
      revokedLeaseIds: leaseIdsToRevoke,
      totalRevoked: grantIdsToRevoke.length + leaseIdsToRevoke.length,
      revokedAtIso: timestamp,
    };
  }

  private matchesWildcardNamespace(pattern: string, actionName: string): boolean {
    const normPattern = String(pattern || '').trim().toLowerCase();
    const normAction = String(actionName || '').trim().toLowerCase();
    if (normPattern === '*' || normPattern === normAction) {
      return true;
    }
    if (normPattern.endsWith(':*')) {
      const prefix = normPattern.slice(0, -2);
      return normAction === prefix || normAction.startsWith(`${prefix}:`);
    }
    if (normPattern.endsWith('*')) {
      const prefix = normPattern.slice(0, -1);
      return normAction.startsWith(prefix);
    }
    if (normPattern.endsWith(':')) {
      return normAction.startsWith(normPattern);
    }
    return false;
  }

  private matchesRevokePrefixPattern(prefix: string, namespaceValue: string, actionOrToolValue: string): boolean {
    const normPrefix = String(prefix || '').trim().toLowerCase();
    const candidates = [
      String(namespaceValue || '').trim().toLowerCase(),
      String(actionOrToolValue || '').trim().toLowerCase(),
    ];
    return candidates.some((candidate) => {
      if (normPrefix === '*' || normPrefix === '' || normPrefix === candidate) {
        return true;
      }
      if (normPrefix.endsWith(':*')) {
        const root = normPrefix.slice(0, -2);
        return candidate === root || candidate.startsWith(`${root}:`);
      }
      if (normPrefix.endsWith('*')) {
        const root = normPrefix.slice(0, -1);
        return candidate.startsWith(root);
      }
      if (normPrefix.endsWith(':')) {
        return candidate.startsWith(normPrefix);
      }
      return candidate.startsWith(normPrefix);
    });
  }

  public createLease(lease: ApprovalLease): void {
    // Fail-closed endpoint validation at the persistence boundary: an
    // endpoint that does not conform is never persisted (which would
    // silently widen or narrow the operator's approval scope).
    const endpointScope = lease.endpoint !== undefined
      ? parseApprovalLeaseEndpoint(lease.endpoint)
      : null;
    if (lease.endpoint !== undefined && endpointScope === null) {
      throw new Error(`Invalid endpoint scope on lease "${lease.leaseId}": expected a non-empty string of at most 1024 characters.`);
    }

    const namespace = `lease:${lease.toolQualifiedName.toLowerCase()}`;
    this.db.prepare(`
      INSERT OR REPLACE INTO leases (
        lease_id, namespace, subject_id, workspace_id, channel_id,
        tool_qualified_name, tool_fingerprint, risk_class_at_grant,
        allowed_operations_json, created_at, expires_at, revoked_at,
        grant_reason, grant_source, audit_correlation_id, endpoint
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      lease.leaseId,
      namespace,
      lease.subjectId,
      lease.workspaceId,
      lease.channelId ?? null,
      lease.toolQualifiedName,
      lease.toolFingerprint,
      lease.riskClassAtGrant,
      JSON.stringify(lease.allowedOperations),
      lease.createdAt,
      lease.expiresAt,
      lease.revokedAt ?? null,
      lease.grantReason,
      lease.grantSource,
      lease.auditCorrelationId,
      endpointScope,
    );
  }

  public getLease(leaseId: string): ApprovalLease | undefined {
    const row = this.db.prepare(`SELECT * FROM leases WHERE lease_id = ?`).get(leaseId) as LeaseRow | undefined;
    return row ? this.mapLeaseRow(row) : undefined;
  }

  public revokeLease(leaseId: string, revokedAt: string): void {
    this.db.prepare(`UPDATE leases SET revoked_at = ? WHERE lease_id = ?`).run(revokedAt, leaseId);
  }

  public findLeaseForSubjectToolWorkspace(
    subjectId: string,
    toolQualifiedName: string,
    workspaceId: string,
  ): ApprovalLease[] {
    const rows = this.db.prepare(`
      SELECT * FROM leases
      WHERE subject_id = ? AND tool_qualified_name = ? AND workspace_id = ?
      ORDER BY created_at ASC
    `).all(subjectId, toolQualifiedName, workspaceId) as LeaseRow[];
    return rows.map((r) => this.mapLeaseRow(r));
  }

  public findLeasesForTool(toolQualifiedName: string): ApprovalLease[] {
    const rows = this.db.prepare(`
      SELECT * FROM leases
      WHERE LOWER(tool_qualified_name) = LOWER(?)
      ORDER BY created_at DESC
    `).all(toolQualifiedName) as LeaseRow[];
    return rows.map((r) => this.mapLeaseRow(r));
  }

  public listActiveLeases(nowIso?: string): ApprovalLease[] {
    const timestamp = nowIso ?? this.now().toISOString();
    const rows = this.db.prepare(`
      SELECT * FROM leases
      WHERE revoked_at IS NULL AND expires_at > ?
      ORDER BY created_at ASC
    `).all(timestamp) as LeaseRow[];
    return rows.map((r) => this.mapLeaseRow(r));
  }

  public clearForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('clearForTests is only allowed in test environment');
    }
    this.db.prepare(`DELETE FROM grants`).run();
    this.db.prepare(`DELETE FROM leases`).run();
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }

  private mapGrantRow(row: GrantRow): PersistedGrantRecord {
    let parsedMetadata: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(row.metadata_json || '{}') as unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsedMetadata = raw as Record<string, unknown>;
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn('Failed to parse metadata_json for grant row', {
        grantId: row.grant_id,
        error: err.message,
      });
      parsedMetadata = {};
    }

    return {
      grantId: row.grant_id,
      namespace: row.namespace,
      actionName: row.action_name,
      scope: row.scope as GrantScope,
      choice: row.choice as ApprovalChoice,
      sessionId: row.session_id,
      profileId: row.profile_id,
      workspaceId: row.workspace_id,
      subjectId: row.subject_id,
      sourceId: row.source_id,
      riskTier: row.risk_tier,
      grantedBy: row.granted_by,
      grantedAt: row.granted_at,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      revokeReason: row.revoke_reason,
      receiptId: row.receipt_id,
      metadata: parsedMetadata,
    };
  }

  private mapLeaseRow(row: LeaseRow): ApprovalLease {
    let parsedOps: string[] = [];
    try {
      const raw = JSON.parse(row.allowed_operations_json || '[]') as unknown;
      if (Array.isArray(raw)) {
        parsedOps = raw.map((item) => String(item));
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn('Failed to parse allowed_operations_json for lease row', {
        leaseId: row.lease_id,
        error: err.message,
      });
      parsedOps = [];
    }

    const lease: ApprovalLease = {
      leaseId: row.lease_id,
      subjectId: row.subject_id,
      workspaceId: row.workspace_id,
      toolQualifiedName: row.tool_qualified_name,
      toolFingerprint: row.tool_fingerprint,
      riskClassAtGrant: row.risk_class_at_grant as ApprovalLeaseRiskClass,
      allowedOperations: parsedOps,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      grantReason: row.grant_reason,
      grantSource: row.grant_source as ApprovalLease['grantSource'],
      auditCorrelationId: row.audit_correlation_id,
    };

    if (row.channel_id) {
      lease.channelId = row.channel_id;
    }
    if (row.revoked_at) {
      lease.revokedAt = row.revoked_at;
    }
    if (row.endpoint) {
      const endpointScope = parseApprovalLeaseEndpoint(row.endpoint);
      if (endpointScope !== null) {
        lease.endpoint = endpointScope;
      } else {
        // Fail-closed: a corrupt endpoint scope is dropped, so the lease
        // stays tool+workspace scoped and can never satisfy an
        // endpoint-scoped semantic ask.
        logger.warn('Dropping invalid endpoint scope from lease row; the lease remains tool+workspace scoped', {
          leaseId: row.lease_id,
        });
      }
    }

    return lease;
  }
}
