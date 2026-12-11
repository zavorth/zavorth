/**
 * External Agent Discovery Cache — SQLite store (Phase P1.b.1).
 *
 * Persistent probe cache for universal agent discovery. Entries are keyed
 * by hash(path + mtime) so an identical binary is never re-probed; TTL
 * expiry and mtime changes invalidate smartly, and an expired entry can
 * still be served (flagged `stale: true`) when every discovery source is
 * offline — the fallback is honest, never silent. Mirrors the hardened
 * pattern of ExternalAgentSessionSqliteStore (fail-closed schema and
 * prepared statements; corrupted rows degrade into logged misses).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import BetterSqlite3 from 'better-sqlite3';
import type { DiscoverySourceKind } from '../../domain/external-agents/discovery/DiscoverySourceKind.js';
import { isDiscoverySourceKind } from '../../domain/external-agents/discovery/DiscoverySourceKind.js';
import { isDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { logger } from '../../logger.js';

/** Default cache TTL: 24 hours. */
export const DEFAULT_DISCOVERY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface ExternalAgentDiscoveryCacheEntryInput {
  readonly fingerprint: string;
  readonly sourceKind: DiscoverySourceKind;
  readonly evidence: readonly string[];
  readonly rawManifest?: unknown;
  readonly declaredCapabilities?: readonly string[];
  readonly path: string;
  readonly mtimeMs: number;
}

export interface ExternalAgentDiscoveryCacheEntry extends ExternalAgentDiscoveryCacheEntryInput {
  readonly cachedAt: string;
  readonly expiresAt: string;
}

export interface ExternalAgentDiscoveryCacheLookupResult {
  readonly entry: ExternalAgentDiscoveryCacheEntry;
  readonly stale: boolean;
}

export interface ExternalAgentDiscoveryBulkLookupResult {
  readonly hits: ReadonlyMap<string, ExternalAgentDiscoveryCacheLookupResult>;
  readonly misses: readonly string[];
}

export interface ExternalAgentDiscoveryCacheStoreRuntime {
  readonly now?: () => Date;
  readonly projectRoot?: string;
  readonly dbPath?: string;
  readonly db?: BetterSqlite3.Database;
  readonly ttlMs?: number;
}

interface DiscoveryCacheRow {
  cache_key: string;
  fingerprint: string;
  source_kind: string;
  evidence: string;
  raw_manifest: string | null;
  declared_capabilities: string | null;
  path: string;
  mtime_ms: string;
  cached_at: string;
  expires_at: string;
}

const SELECT_COLUMNS =
  'SELECT cache_key, fingerprint, source_kind, evidence, raw_manifest, declared_capabilities, path, mtime_ms, cached_at, expires_at FROM external_agent_discovery_cache';

/**
 * Cache key = sha256(path :: mtime): identical binaries (same path, same
 * modification time) share one key and are never re-probed. Throws on an
 * empty path or non-finite mtime — a caller programming error.
 */
export function computeDiscoveryCacheKey(filePath: string, mtimeMs: number): string {
  const normalized = filePath.trim();
  if (!normalized || !Number.isFinite(mtimeMs)) {
    throw new Error('discovery cache key requires a non-empty path and a finite mtime');
  }
  return createHash('sha256').update(`${normalized}::${mtimeMs}`, 'utf8').digest('hex');
}

export class ExternalAgentDiscoveryCacheStore {
  private readonly now: () => Date;
  private readonly db: BetterSqlite3.Database;
  private readonly ttlMs: number;

  constructor(runtime: ExternalAgentDiscoveryCacheStoreRuntime = {}) {
    if (runtime.ttlMs !== undefined && (!Number.isFinite(runtime.ttlMs) || runtime.ttlMs <= 0)) {
      throw new Error('discovery cache TTL must be a positive number of milliseconds');
    }
    this.ttlMs = runtime.ttlMs ?? DEFAULT_DISCOVERY_CACHE_TTL_MS;
    this.now = runtime.now ?? (() => new Date());

    if (runtime.db) {
      this.db = runtime.db;
    } else {
      const projectRoot = runtime.projectRoot ?? process.cwd();
      const dbPath =
        runtime.dbPath ?? path.join(projectRoot, 'data', 'runtime', 'external-agent-discovery-cache.sqlite');
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      this.db = new BetterSqlite3(dbPath);
    }

    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS external_agent_discovery_cache (
        cache_key TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        source_kind TEXT NOT NULL,
        evidence TEXT NOT NULL,
        raw_manifest TEXT,
        declared_capabilities TEXT,
        path TEXT NOT NULL,
        mtime_ms TEXT NOT NULL,
        cached_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ext_agent_discovery_fingerprint ON external_agent_discovery_cache(fingerprint);
      CREATE INDEX IF NOT EXISTS idx_ext_agent_discovery_path ON external_agent_discovery_cache(path);
    `);
  }

  /** Upserts one probe result under its path+mtime key (fail-closed input). */
  public save(input: ExternalAgentDiscoveryCacheEntryInput): ExternalAgentDiscoveryCacheEntry {
    if (!isDiscoveredAgentFingerprint(input.fingerprint)) {
      throw new Error('discovery cache save requires a sha-256 candidate fingerprint');
    }
    if (!isDiscoverySourceKind(input.sourceKind)) {
      throw new Error(`discovery cache save rejected unknown source kind: ${String(input.sourceKind)}`);
    }
    if (
      !Array.isArray(input.evidence) ||
      input.evidence.length === 0 ||
      input.evidence.some((item) => typeof item !== 'string' || !item)
    ) {
      throw new Error('discovery cache save requires at least one non-empty evidence receipt');
    }
    if (
      input.declaredCapabilities !== undefined &&
      (!Array.isArray(input.declaredCapabilities) ||
        input.declaredCapabilities.some((item) => typeof item !== 'string' || !item))
    ) {
      throw new Error('discovery cache save rejected declaredCapabilities: expected non-empty strings');
    }
    const filePath = input.path.trim();
    if (!filePath) {
      throw new Error('discovery cache save requires a non-empty path');
    }
    if (!Number.isFinite(input.mtimeMs)) {
      throw new Error('discovery cache save requires a finite mtime');
    }

    const cachedAtMs = this.now().getTime();
    const cachedAt = new Date(cachedAtMs).toISOString();
    const expiresAt = new Date(cachedAtMs + this.ttlMs).toISOString();
    const cacheKey = computeDiscoveryCacheKey(filePath, input.mtimeMs);

    const stmt = this.db.prepare(`
      INSERT INTO external_agent_discovery_cache (
        cache_key, fingerprint, source_kind, evidence, raw_manifest, declared_capabilities, path, mtime_ms, cached_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        fingerprint = excluded.fingerprint,
        source_kind = excluded.source_kind,
        evidence = excluded.evidence,
        raw_manifest = excluded.raw_manifest,
        declared_capabilities = excluded.declared_capabilities,
        mtime_ms = excluded.mtime_ms,
        cached_at = excluded.cached_at,
        expires_at = excluded.expires_at
    `);
    stmt.run(
      cacheKey,
      input.fingerprint,
      input.sourceKind,
      JSON.stringify(input.evidence),
      serializeJsonField(input.rawManifest),
      input.declaredCapabilities === undefined ? null : JSON.stringify(input.declaredCapabilities),
      filePath,
      String(input.mtimeMs),
      cachedAt,
      expiresAt,
    );

    return {
      fingerprint: input.fingerprint,
      sourceKind: input.sourceKind,
      evidence: [...input.evidence],
      rawManifest: input.rawManifest,
      declaredCapabilities: input.declaredCapabilities === undefined ? undefined : [...input.declaredCapabilities],
      path: filePath,
      mtimeMs: input.mtimeMs,
      cachedAt,
      expiresAt,
    };
  }

  /**
   * Fresh path+mtime lookup. Miss when unseen, when the file changed
   * (different mtime — obsolete rows are invalidated now) or when the
   * entry expired and the caller did not allow the honest stale
   * fallback (`allowStale: true` → served with `stale: true`).
   */
  public lookup(
    filePath: string,
    mtimeMs: number,
    options: { readonly allowStale?: boolean } = {},
  ): ExternalAgentDiscoveryCacheLookupResult | null {
    const cacheKey = computeDiscoveryCacheKey(filePath, mtimeMs);
    const row = this.rowByKey(cacheKey);
    if (!row) {
      // A changed mtime means changed content — every surviving row for this
      // path is obsolete, so it is invalidated now and the caller re-probes.
      const invalidate = this.db.prepare('DELETE FROM external_agent_discovery_cache WHERE path = ?');
      invalidate.run(filePath.trim());
      return null;
    }
    const entry = this.hydrateEntry(row);
    if (!entry) {
      return null;
    }
    const stale = this.isStale(entry);
    if (stale && options.allowStale !== true) {
      return null;
    }
    return { entry, stale };
  }

  /**
   * Bulk hit/miss classification by candidate fingerprint. When a
   * fingerprint was cached at several mtimes the freshest row wins, and
   * every hit reports its own honest `stale` flag.
   */
  public lookupBulk(fingerprints: readonly string[]): ExternalAgentDiscoveryBulkLookupResult {
    const stmt = this.db.prepare(`${SELECT_COLUMNS} WHERE fingerprint = ? ORDER BY cached_at DESC LIMIT 1`);
    const hits = new Map<string, ExternalAgentDiscoveryCacheLookupResult>();
    const misses: string[] = [];
    const seen = new Set<string>();
    for (const fingerprint of fingerprints) {
      const key = typeof fingerprint === 'string' ? fingerprint : '';
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const row = stmt.get(key) as DiscoveryCacheRow | undefined;
      const entry = row ? this.hydrateEntry(row) : null;
      if (!entry) {
        misses.push(key);
        continue;
      }
      hits.set(entry.fingerprint, { entry, stale: this.isStale(entry) });
    }
    return { hits, misses };
  }

  /** Deletes every expired row; returns how many were pruned. */
  public pruneExpired(): number {
    const stmt = this.db.prepare('DELETE FROM external_agent_discovery_cache WHERE expires_at <= ?');
    const info = stmt.run(this.now().toISOString());
    return Number(info.changes);
  }

  public close(): void {
    try {
      this.db.close();
    } catch (error) { logger.debug('ignore — mirror ExternalAgentSessionSqliteStore', error); }
  }

  private rowByKey(cacheKey: string): DiscoveryCacheRow | undefined {
    const stmt = this.db.prepare(`${SELECT_COLUMNS} WHERE cache_key = ?`);
    return stmt.get(cacheKey) as DiscoveryCacheRow | undefined;
  }

  private isStale(entry: ExternalAgentDiscoveryCacheEntry): boolean {
    return this.now().getTime() >= Date.parse(entry.expiresAt);
  }

  /** Deserializes a row; corrupted rows are logged and rejected as misses. */
  private hydrateEntry(row: DiscoveryCacheRow): ExternalAgentDiscoveryCacheEntry | null {
    const reject = (reason: string): null => {
      logger.warn(
        `[ExternalAgentDiscoveryCacheStore] Rejected corrupted discovery cache row ${row.cache_key}: ${reason}`,
      );
      return null;
    };

    if (!isDiscoveredAgentFingerprint(row.fingerprint)) {
      return reject('fingerprint is not a sha-256 hex digest');
    }
    if (!isDiscoverySourceKind(row.source_kind)) {
      return reject('unknown source kind');
    }

    let evidence: unknown;
    try {
      evidence = JSON.parse(row.evidence);
    } catch {
      return reject('evidence is not valid JSON');
    }
    if (!Array.isArray(evidence) || evidence.length === 0 || evidence.some((item) => typeof item !== 'string' || !item)) {
      return reject('evidence must be a non-empty array of non-empty strings');
    }

    let rawManifest: unknown;
    if (row.raw_manifest !== null) {
      try {
        rawManifest = JSON.parse(row.raw_manifest);
      } catch {
        return reject('raw manifest is not valid JSON');
      }
    }

    let declaredCapabilities: string[] | undefined;
    if (row.declared_capabilities !== null) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.declared_capabilities);
      } catch {
        return reject('declared capabilities is not valid JSON');
      }
      if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string' || !item)) {
        return reject('declared capabilities must be an array of non-empty strings');
      }
      declaredCapabilities = parsed;
    }

    const mtimeMs = Number(row.mtime_ms);
    if (!Number.isFinite(mtimeMs)) {
      return reject('mtime is not a finite number');
    }
    if (!Number.isFinite(Date.parse(row.cached_at)) || !Number.isFinite(Date.parse(row.expires_at))) {
      return reject('timestamps are not parseable dates');
    }
    if (typeof row.path !== 'string' || !row.path) {
      return reject('path is missing');
    }

    return {
      fingerprint: row.fingerprint,
      sourceKind: row.source_kind,
      evidence,
      rawManifest,
      declaredCapabilities,
      path: row.path,
      mtimeMs,
      cachedAt: row.cached_at,
      expiresAt: row.expires_at,
    };
  }
}

/** Serializes an opaque manifest field; unserializable values degrade to null (warned). */
function serializeJsonField(value: unknown): string | null {
  if (value === undefined) {
    return null;
  }
  try {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? null : serialized;
  } catch (error: unknown) {
    logger.warn('[ExternalAgentDiscoveryCacheStore] Manifest field was not serializable; cached as null', error);
    return null;
  }
}
