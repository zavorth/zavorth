import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type {
  ActorIdentity,
  ActorKind,
  ActorStatus,
} from '../../domain/governance/domain/actors/ActorIdentity.js';
import {
  DEFAULT_PUBLIC_GUEST_BUNDLE,
  OWNER_CAPABILITY_BUNDLE,
  type CapabilityBundle,
  type CapabilityGrant,
  type CapabilityRiskLevel,
} from '../../domain/governance/domain/actors/CapabilityBundle.js';
import type {
  CouponCode,
  CouponRedemption,
  CouponStatus,
} from '../../domain/governance/domain/actors/CouponCode.js';
import type { BlockedActorEntry } from '../../domain/governance/domain/actors/policies/BlocklistPolicy.js';
import { logger } from '../../logger.js';

type SqliteStatement = {
  run(...params: unknown[]): { changes?: number };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
};

type SqliteDatabase = {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
};

type SqliteConstructor = new (filePath: string) => SqliteDatabase;

interface ActorRow {
  actor_id: string;
  surface: string;
  platform_actor_ref: string;
  display_name: string;
  kind: string;
  role: string;
  permissions_json: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  metadata_json: string | null;
}

interface BundleRow {
  bundle_id: string;
  label: string;
  capabilities_json: string;
  spend_ceiling_per_day_usd: number | null;
  require_approval_above_risk: string | null;
  metadata_json: string | null;
}

interface BindingRow {
  actor_id: string;
  bundle_id: string;
  bound_at: string;
  is_live: number;
  snapshot_capabilities_json: string | null;
}

interface CouponRow {
  code_hash: string;
  label: string;
  bundle_id: string;
  bundle_snapshot_json: string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  restricted_to_surface: string | null;
  activation_window_json: string | null;
  status: string;
  redemptions_json: string;
  spend_ceiling_usd: number | null;
  created_at: string;
  updated_at: string;
}

interface BlocklistRow {
  platform_actor_ref: string;
  surface: string | null;
  reason: string;
  blocked_at: string;
  expires_at: string | null;
}

export interface ActorAuditEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly actorId: string;
  readonly surface: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly timestamp: string;
}

export interface ActorSqliteStoreOptions {
  readonly dbPath?: string;
}

export class ActorSqliteStore {
  private readonly db: SqliteDatabase;
  private readonly dbPath: string;

  constructor(options: ActorSqliteStoreOptions = {}) {
    this.dbPath = options.dbPath === ':memory:'
      ? ':memory:'
      : path.resolve(options.dbPath || path.join(process.cwd(), '.zavorth', 'actors.db'));

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new (BetterSqlite3 as unknown as SqliteConstructor)(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
    this.seedDefaults();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS actors (
        actor_id TEXT PRIMARY KEY,
        surface TEXT NOT NULL,
        platform_actor_ref TEXT NOT NULL,
        display_name TEXT NOT NULL,
        kind TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        permissions_json TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        metadata_json TEXT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_actors_surface_ref
        ON actors (surface, platform_actor_ref);

    `);

    const actorColumns = this.db.prepare('PRAGMA table_info(actors)').all() as Array<{ name: string }>;
    const columnNames = new Set(actorColumns.map((col) => col.name));
    if (!columnNames.has('role')) {
      this.db.exec("ALTER TABLE actors ADD COLUMN role TEXT NOT NULL DEFAULT 'member';");
    }
    if (!columnNames.has('permissions_json')) {
      this.db.exec('ALTER TABLE actors ADD COLUMN permissions_json TEXT;');
    }

    this.db.exec(`

      CREATE TABLE IF NOT EXISTS capability_bundles (
        bundle_id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        capabilities_json TEXT NOT NULL,
        spend_ceiling_per_day_usd REAL,
        require_approval_above_risk TEXT,
        metadata_json TEXT
      );

      CREATE TABLE IF NOT EXISTS actor_bundle_bindings (
        actor_id TEXT PRIMARY KEY REFERENCES actors(actor_id) ON DELETE CASCADE,
        bundle_id TEXT NOT NULL REFERENCES capability_bundles(bundle_id) ON DELETE CASCADE,
        bound_at TEXT NOT NULL,
        is_live INTEGER NOT NULL DEFAULT 1,
        snapshot_capabilities_json TEXT
      );

      CREATE TABLE IF NOT EXISTS coupon_codes (
        code_hash TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        bundle_id TEXT NOT NULL REFERENCES capability_bundles(bundle_id) ON DELETE RESTRICT,
        bundle_snapshot_json TEXT,
        max_uses INTEGER,
        uses_count INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        restricted_to_surface TEXT,
        activation_window_json TEXT,
        status TEXT NOT NULL,
        redemptions_json TEXT NOT NULL DEFAULT '[]',
        spend_ceiling_usd REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS actor_blocklist (
        platform_actor_ref TEXT NOT NULL,
        surface TEXT,
        reason TEXT NOT NULL,
        blocked_at TEXT NOT NULL,
        expires_at TEXT,
        PRIMARY KEY (platform_actor_ref, surface)
      );

      CREATE INDEX IF NOT EXISTS idx_actor_blocklist_ref
        ON actor_blocklist (platform_actor_ref);

      CREATE TABLE IF NOT EXISTS actor_audit_log (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        surface TEXT NOT NULL,
        details_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_actor_audit_actor
        ON actor_audit_log (actor_id);

      CREATE INDEX IF NOT EXISTS idx_actor_audit_type
        ON actor_audit_log (event_type);
    `);
  }

  private seedDefaults(): void {
    if (!this.getBundleById(OWNER_CAPABILITY_BUNDLE.bundleId)) {
      this.upsertBundle(OWNER_CAPABILITY_BUNDLE);
    }
    if (!this.getBundleById(DEFAULT_PUBLIC_GUEST_BUNDLE.bundleId)) {
      this.upsertBundle(DEFAULT_PUBLIC_GUEST_BUNDLE);
    }
  }

  // ==========================================
  // Actor Identity CRUD
  // ==========================================

  public upsertActor(actor: ActorIdentity): void {
    const stmt = this.db.prepare(`
      INSERT INTO actors (
        actor_id, surface, platform_actor_ref, display_name, kind, role, permissions_json, status, created_at, updated_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(actor_id) DO UPDATE SET
        surface = excluded.surface,
        platform_actor_ref = excluded.platform_actor_ref,
        display_name = excluded.display_name,
        kind = excluded.kind,
        role = excluded.role,
        permissions_json = excluded.permissions_json,
        status = excluded.status,
        updated_at = excluded.updated_at,
        metadata_json = excluded.metadata_json
    `);

    stmt.run(
      actor.actorId,
      actor.surface,
      actor.platformActorRef,
      actor.displayName,
      actor.kind,
      actor.role,
      actor.permissions ? JSON.stringify(actor.permissions) : null,
      actor.status,
      actor.createdAt,
      actor.updatedAt,
      actor.metadata ? JSON.stringify(actor.metadata) : null,
    );
  }

  public getActorById(actorId: string): ActorIdentity | null {
    const stmt = this.db.prepare(`
      SELECT * FROM actors WHERE actor_id = ?
    `);
    const row = stmt.get(actorId) as ActorRow | undefined;
    if (!row) {
      return null;
    }
    return this.mapActorRow(row);
  }

  public getActorByPlatformRef(surface: string, platformActorRef: string): ActorIdentity | null {
    const stmt = this.db.prepare(`
      SELECT * FROM actors WHERE surface = ? AND platform_actor_ref = ?
    `);
    const row = stmt.get(surface, platformActorRef) as ActorRow | undefined;
    if (!row) {
      return null;
    }
    return this.mapActorRow(row);
  }

  public listActors(): ActorIdentity[] {
    const stmt = this.db.prepare(`
      SELECT * FROM actors ORDER BY created_at ASC
    `);
    const rows = stmt.all() as ActorRow[];
    return rows.map((r) => this.mapActorRow(r));
  }

  public updateActorStatus(actorId: string, status: ActorStatus): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE actors SET status = ?, updated_at = ? WHERE actor_id = ?
    `);
    stmt.run(status, now, actorId);
  }

  public deleteActor(actorId: string): boolean {
    const stmt = this.db.prepare(`
      DELETE FROM actors WHERE actor_id = ?
    `);
    const res = stmt.run(actorId);
    return Boolean(res.changes && res.changes > 0);
  }

  private mapActorRow(row: ActorRow): ActorIdentity {
    let metadata: Record<string, unknown> | undefined;
    if (row.metadata_json) {
      try {
        metadata = JSON.parse(row.metadata_json) as Record<string, unknown>;
      } catch {
        metadata = undefined;
      }
    }

    let permissions: string[] = [];
    if (row.permissions_json) {
      try {
        permissions = JSON.parse(row.permissions_json) as string[];
      } catch {
        permissions = [];
      }
    }

    return {
      actorId: row.actor_id,
      surface: row.surface,
      platformActorRef: row.platform_actor_ref,
      displayName: row.display_name,
      kind: row.kind as ActorKind,
      role: row.role as 'owner' | 'admin' | 'member',
      permissions: permissions as readonly ('execute_tool' | 'manage_system' | 'manage_actors' | 'manage_surfaces')[],
      status: row.status as ActorStatus,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      metadata,
    };
  }

  // ==========================================
  // Capability Bundle CRUD & Bindings
  // ==========================================

  public upsertBundle(bundle: CapabilityBundle): void {
    const stmt = this.db.prepare(`
      INSERT INTO capability_bundles (
        bundle_id, label, capabilities_json, spend_ceiling_per_day_usd, require_approval_above_risk, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(bundle_id) DO UPDATE SET
        label = excluded.label,
        capabilities_json = excluded.capabilities_json,
        spend_ceiling_per_day_usd = excluded.spend_ceiling_per_day_usd,
        require_approval_above_risk = excluded.require_approval_above_risk,
        metadata_json = excluded.metadata_json
    `);

    stmt.run(
      bundle.bundleId,
      bundle.label,
      JSON.stringify(bundle.capabilities),
      bundle.spendCeilingPerDayUsd ?? null,
      bundle.requireApprovalAboveRisk ?? null,
      bundle.metadata ? JSON.stringify(bundle.metadata) : null,
    );
  }

  public getBundleById(bundleId: string): CapabilityBundle | null {
    const stmt = this.db.prepare(`
      SELECT * FROM capability_bundles WHERE bundle_id = ?
    `);
    const row = stmt.get(bundleId) as BundleRow | undefined;
    if (!row) {
      return null;
    }
    return this.mapBundleRow(row);
  }

  public listBundles(): CapabilityBundle[] {
    const stmt = this.db.prepare(`
      SELECT * FROM capability_bundles ORDER BY bundle_id ASC
    `);
    const rows = stmt.all() as BundleRow[];
    return rows.map((r) => this.mapBundleRow(r));
  }

  public deleteBundle(bundleId: string): boolean {
    const stmt = this.db.prepare(`
      DELETE FROM capability_bundles WHERE bundle_id = ?
    `);
    const res = stmt.run(bundleId);
    return Boolean(res.changes && res.changes > 0);
  }

  public bindActorToBundle(
    actorId: string,
    bundleId: string,
    isLive = true,
    snapshotCapabilities?: readonly CapabilityGrant[],
  ): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO actor_bundle_bindings (
        actor_id, bundle_id, bound_at, is_live, snapshot_capabilities_json
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(actor_id) DO UPDATE SET
        bundle_id = excluded.bundle_id,
        bound_at = excluded.bound_at,
        is_live = excluded.is_live,
        snapshot_capabilities_json = excluded.snapshot_capabilities_json
    `);

    stmt.run(
      actorId,
      bundleId,
      now,
      isLive ? 1 : 0,
      snapshotCapabilities ? JSON.stringify(snapshotCapabilities) : null,
    );
  }

  public getActorBundle(actorId: string): CapabilityBundle | null {
    const stmt = this.db.prepare(`
      SELECT b.*, ab.is_live, ab.snapshot_capabilities_json
      FROM actor_bundle_bindings ab
      JOIN capability_bundles b ON ab.bundle_id = b.bundle_id
      WHERE ab.actor_id = ?
    `);

    const row = stmt.get(actorId) as (BundleRow & { is_live: number; snapshot_capabilities_json: string | null }) | undefined;
    if (!row) {
      return null;
    }

    if (row.is_live === 0 && row.snapshot_capabilities_json) {
      try {
        const snapshotCaps = JSON.parse(row.snapshot_capabilities_json) as CapabilityGrant[];
        return {
          bundleId: row.bundle_id,
          label: `${row.label} (Frozen Snapshot)`,
          capabilities: snapshotCaps,
          spendCeilingPerDayUsd: row.spend_ceiling_per_day_usd ?? undefined,
          requireApprovalAboveRisk: (row.require_approval_above_risk as CapabilityRiskLevel) ?? undefined,
        };
      } catch (error) { logger.debug('Fallback to live bundle if corrupted', error); }
    }

    return this.mapBundleRow(row);
  }

  private mapBundleRow(row: BundleRow): CapabilityBundle {
    let capabilities: CapabilityGrant[] = [];
    try {
      capabilities = JSON.parse(row.capabilities_json) as CapabilityGrant[];
    } catch {
      capabilities = [];
    }

    let metadata: Record<string, unknown> | undefined;
    if (row.metadata_json) {
      try {
        metadata = JSON.parse(row.metadata_json) as Record<string, unknown>;
      } catch {
        metadata = undefined;
      }
    }

    return {
      bundleId: row.bundle_id,
      label: row.label,
      capabilities,
      spendCeilingPerDayUsd: row.spend_ceiling_per_day_usd ?? undefined,
      requireApprovalAboveRisk: (row.require_approval_above_risk as CapabilityRiskLevel) ?? undefined,
      metadata,
    };
  }

  // ==========================================
  // Coupon Code Operations
  // ==========================================

  public createCoupon(coupon: CouponCode): void {
    const stmt = this.db.prepare(`
      INSERT INTO coupon_codes (
        code_hash, label, bundle_id, bundle_snapshot_json, max_uses, uses_count,
        expires_at, restricted_to_surface, activation_window_json, status,
        redemptions_json, spend_ceiling_usd, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      coupon.codeHash,
      coupon.label,
      coupon.bundleId,
      coupon.bundleSnapshot ? JSON.stringify(coupon.bundleSnapshot) : null,
      coupon.maxUses ?? null,
      coupon.usesCount,
      coupon.expiresAt ?? null,
      coupon.restrictedToSurface ?? null,
      coupon.activationWindow ? JSON.stringify(coupon.activationWindow) : null,
      coupon.status,
      JSON.stringify(coupon.redemptions),
      coupon.spendCeilingUsd ?? null,
      coupon.createdAt,
      coupon.updatedAt,
    );
  }

  public getCouponByHash(codeHash: string): CouponCode | null {
    const stmt = this.db.prepare(`
      SELECT * FROM coupon_codes WHERE code_hash = ?
    `);
    const row = stmt.get(codeHash) as CouponRow | undefined;
    if (!row) {
      return null;
    }
    return this.mapCouponRow(row);
  }

  public listCoupons(): CouponCode[] {
    const stmt = this.db.prepare(`
      SELECT * FROM coupon_codes ORDER BY created_at DESC
    `);
    const rows = stmt.all() as CouponRow[];
    return rows.map((r) => this.mapCouponRow(r));
  }

  public updateCouponStatus(codeHash: string, status: CouponStatus): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE coupon_codes SET status = ?, updated_at = ? WHERE code_hash = ?
    `);
    stmt.run(status, now, codeHash);
  }

  public recordCouponRedemption(codeHash: string, redemption: CouponRedemption): void {
    const coupon = this.getCouponByHash(codeHash);
    if (!coupon) {
      throw new Error(`Cannot record redemption: coupon with hash ${codeHash} does not exist.`);
    }

    const updatedRedemptions = [...coupon.redemptions, redemption];
    const newUsesCount = coupon.usesCount + 1;
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      UPDATE coupon_codes
      SET uses_count = ?, redemptions_json = ?, updated_at = ?
      WHERE code_hash = ?
    `);

    stmt.run(newUsesCount, JSON.stringify(updatedRedemptions), now, codeHash);
  }

  private mapCouponRow(row: CouponRow): CouponCode {
    let redemptions: CouponRedemption[] = [];
    try {
      redemptions = JSON.parse(row.redemptions_json) as CouponRedemption[];
    } catch {
      redemptions = [];
    }

    let bundleSnapshot: CapabilityBundle | undefined;
    if (row.bundle_snapshot_json) {
      try {
        bundleSnapshot = JSON.parse(row.bundle_snapshot_json) as CapabilityBundle;
      } catch {
        bundleSnapshot = undefined;
      }
    }

    let activationWindow: { startsAt: string; endsAt: string } | undefined;
    if (row.activation_window_json) {
      try {
        activationWindow = JSON.parse(row.activation_window_json) as { startsAt: string; endsAt: string };
      } catch {
        activationWindow = undefined;
      }
    }

    return {
      codeHash: row.code_hash,
      label: row.label,
      bundleId: row.bundle_id,
      bundleSnapshot,
      maxUses: row.max_uses ?? undefined,
      usesCount: row.uses_count,
      expiresAt: row.expires_at ?? undefined,
      restrictedToSurface: row.restricted_to_surface ?? undefined,
      activationWindow,
      status: row.status as CouponStatus,
      redemptions,
      spendCeilingUsd: row.spend_ceiling_usd ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  // ==========================================
  // Global Blocklist Operations
  // ==========================================

  public addToBlocklist(entry: BlockedActorEntry): void {
    const surfaceVal = entry.surface ?? '';
    const stmt = this.db.prepare(`
      INSERT INTO actor_blocklist (
        platform_actor_ref, surface, reason, blocked_at, expires_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(platform_actor_ref, surface) DO UPDATE SET
        reason = excluded.reason,
        blocked_at = excluded.blocked_at,
        expires_at = excluded.expires_at
    `);

    stmt.run(
      entry.platformActorRef.trim().toLowerCase(),
      surfaceVal,
      entry.reason,
      entry.blockedAt,
      entry.expiresAt ?? null,
    );
  }

  public removeFromBlocklist(platformActorRef: string, surface?: string): void {
    const ref = platformActorRef.trim().toLowerCase();
    if (surface !== undefined) {
      const stmt = this.db.prepare(`
        DELETE FROM actor_blocklist WHERE platform_actor_ref = ? AND surface = ?
      `);
      stmt.run(ref, surface);
    } else {
      const stmt = this.db.prepare(`
        DELETE FROM actor_blocklist WHERE platform_actor_ref = ?
      `);
      stmt.run(ref);
    }
  }

  public isBlocked(platformActorRef: string, surface?: string): boolean {
    const ref = platformActorRef.trim().toLowerCase();
    const nowIso = new Date().toISOString();

    const stmt = this.db.prepare(`
      SELECT * FROM actor_blocklist
      WHERE platform_actor_ref = ?
        AND (surface = '' OR surface IS NULL OR surface = ?)
    `);

    const rows = stmt.all(ref, surface ?? '') as BlocklistRow[];
    for (const row of rows) {
      if (row.expires_at) {
        const expiryMs = Date.parse(row.expires_at);
        if (!Number.isNaN(expiryMs) && Date.now() > expiryMs) {
          continue;
        }
      }
      return true;
    }

    return false;
  }

  public listBlocklist(): BlockedActorEntry[] {
    const stmt = this.db.prepare(`
      SELECT * FROM actor_blocklist ORDER BY blocked_at DESC
    `);
    const rows = stmt.all() as BlocklistRow[];
    return rows.map((r) => ({
      platformActorRef: r.platform_actor_ref,
      surface: r.surface || undefined,
      reason: r.reason,
      blockedAt: r.blocked_at,
      expiresAt: r.expires_at ?? undefined,
    }));
  }

  // ==========================================
  // Actor Audit Log Operations
  // ==========================================

  public recordAuditEvent(event: ActorAuditEvent): void {
    const stmt = this.db.prepare(`
      INSERT INTO actor_audit_log (
        event_id, event_type, actor_id, surface, details_json, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      event.eventId,
      event.eventType,
      event.actorId,
      event.surface,
      JSON.stringify(event.details),
      event.timestamp,
    );
  }

  public listAuditEvents(filter?: { actorId?: string; eventType?: string }): ActorAuditEvent[] {
    let sql = 'SELECT * FROM actor_audit_log';
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (filter?.actorId) {
      conditions.push('actor_id = ?');
      params.push(filter.actorId);
    }
    if (filter?.eventType) {
      conditions.push('event_type = ?');
      params.push(filter.eventType);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ' ORDER BY timestamp DESC';

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as Array<{
      event_id: string;
      event_type: string;
      actor_id: string;
      surface: string;
      details_json: string;
      timestamp: string;
    }>;

    return rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        details = JSON.parse(r.details_json) as Record<string, unknown>;
      } catch {
        details = {};
      }
      return {
        eventId: r.event_id,
        eventType: r.event_type,
        actorId: r.actor_id,
        surface: r.surface,
        details,
        timestamp: r.timestamp,
      };
    });
  }

  public close(): void {
    this.db.close();
  }
}
