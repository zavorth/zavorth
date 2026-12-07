import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { createHash } from 'node:crypto';
import { buildUntrustedContextBlock, sanitizeTrustPlaneText } from '../../../../contracts/security/TrustPlaneTextContract.js';
import { SecureStorageService } from '../../../../application/services/SecureStorageService.js';
import { VectorEmbeddingService } from '../../../../domain/memory/infrastructure/embeddings/VectorEmbeddingService.js';
import { MemoryDraftStoreService } from '../../application/MemoryDraftStoreService.js';
import { writeGovernedMemoryProvenance } from '../../application/AgentProvenanceMemoryBridge.js';
import { stripMemoryScaffolding } from '../../application/services/MemoryIngestionHygiene.js';
import {
  createMemoryCitation,
  type MemoryCitation,
  validateMemoryCitation,
} from '../../domain/MemoryCitation.js';
import { logger } from '../../../../logger.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
const VECTOR_DIMENSIONS = 768;

/**
 * How many facts a recall reads before it ranks them.
 *
 * The window is the cost of a read: the facts outside it cannot answer the
 * question, however many of them the operator has.
 */
const RECALL_WINDOW = 80;

/**
 * How long a fact lives. The layer says nothing about where the fact belongs:
 * that is the scope, and the scope is never optional.
 */
export type MemoryLayer = 'session' | 'persistent';

/**
 * The storage the memory path writes to.
 *
 * The shared database is the runtime default. A test may hand a private
 * handle instead, and then the memory never leaves the store it was given.
 */
export type MemoryDatabase = {
  run(sql: string, params?: unknown[]): void;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
};

export interface MemoryEntry {
  id: number;
  user_id: string;
  key: string;
  value: string;
  category: string;
  embedding?: string | null;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
  event_type?: string | null;
  /** soft delete timestamp (ISO); null/empty = active */
  deleted_at?: string | null;
  /** JSON metadata blob. */
  metadata_json?: string | null;
  /** JSON citation of the provenance evidence. Never null: an uncited row does not exist. */
  citation_json?: string | null;
  /** Scope identity this memory belongs to. Never null: an unscoped row does not exist. */
  scope_id: string;
  /** The identity the scope was resolved from (project id, remote signature, path hash). */
  scope_identity: string;
  /** Human-readable scope label, for display only. */
  scope_label: string;
  /** The layer the fact belongs to: the session that learned it, or the durable one. */
  layer: MemoryLayer;
  /** When the fact expires (ISO). Null: it does not expire. */
  expires_at?: string | null;
  /** How many times the fact was served. Importance is earned, never declared. */
  recall_count: number;
  /**
   * When the fact was last served (ISO). Null: it was never served.
   *
   * A count alone cannot answer "how long has this fact been unused", which is
   * the question the garbage collector asks before it demotes one. The date
   * answers it, and the demotion never needs to guess.
   */
  last_recalled_at?: string | null;
}

export type MemoryRememberOptions = {
  metadata?: Record<string, unknown> | null;
  /**
   * The provenance evidence that justifies the fact. Required: a memory
   * without a citation is refused before anything is written.
   */
  citation: MemoryCitation;
  /** Scope the memory belongs to. Required: writing without a scope is rejected. */
  scopeId: string;
  /** Scope identity the scope was resolved from. */
  scopeIdentity?: string | null;
  /** Scope label for display. */
  scopeLabel?: string | null;
  /** The layer the fact belongs to. Default: persistent. */
  layer?: MemoryLayer;
  /** When the fact expires (ISO). */
  expiresAt?: string | null;
  /**
   * The vector of the fact, when the caller owns the embedding capability.
   *
   * Absent: the store generates the vector with its own capability. Null: the
   * fact carries no vector. A vector: the caller decided the vector, and the
   * store persists exactly that one — the only way a caller that embeds the
   * query with its own capability can read back a comparable vector.
   */
  embedding?: readonly number[] | null;
};

export type MemoryListOptions = {
  includeDeleted?: boolean;
  category?: string | string[] | null;
  limit?: number;
  /**
   * Scopes the read may touch, most specific first (anchor, then the personal
   * profile). Required and never empty: a read without a scope is an invalid
   * query, not "read everything".
   */
  scopeIds: string[];
  /** The layer the read may touch. Absent: both layers. */
  layer?: MemoryLayer | null;
  /**
   * The vector of the query, when the caller owns the embedding capability.
   *
   * Absent: the store embeds the query with its own capability. Null: the read
   * is lexical only — no vector may admit a fact that does not answer the
   * question.
   */
  queryEmbedding?: readonly number[] | null;
};

type MemoryCandidate = {
  key: string;
  value: string;
  category: string;
};

export type AutoExtractResult = {
  candidates: MemoryCandidate[];
  persisted: boolean;
  mode: 'draft-only' | 'persist';
};

type EmbeddingGenerator = Pick<VectorEmbeddingService, 'generate'>;

/**
 * Persistent memory with local vector retrieval.
 */
export class MemoryService {
  private static semanticFallbackNotified = false;
  private db!: MemoryDatabase;
  private initialized = false;
  private secureStorage = new SecureStorageService();
  private embeddingService: EmbeddingGenerator;
  private hasCustomEmbeddingService: boolean;
  private draftStore: MemoryDraftStoreService;
  private readonly injectedDb: MemoryDatabase | null;
  /** The clock of the plane. A caller that owns a clock owns the timestamps. */
  private readonly now: () => Date;

  constructor(
    options: {
      draftStore?: MemoryDraftStoreService;
      embeddingService?: EmbeddingGenerator;
      /** A private store. When it is absent the shared database is used. */
      db?: MemoryDatabase;
      /** The clock that dates the facts. The system clock when it is absent. */
      now?: () => Date;
    } = {},
  ) {
    this.draftStore = options.draftStore || new MemoryDraftStoreService();
    this.hasCustomEmbeddingService = Boolean(options.embeddingService);
    this.embeddingService =
      options.embeddingService ||
      VectorEmbeddingService.createForConfiguredMode() ||
      new VectorEmbeddingService();
    this.injectedDb = options.db || null;
    this.now = options.now || (() => new Date());
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.db = this.injectedDb ?? (await Database.getInstance());
    // The tables are migrated, not destroyed: a memory that survived the last
    // run of the runtime is still a fact. A table that predates the scope
    // columns is the exception: its rows cannot prove which project they
    // belong to, so it is recreated empty. See
    // docs/adr/0002-session-context-and-memory-scope.md.
    this.migrateMemoryTable('user_memory');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        scope_identity TEXT NOT NULL,
        scope_label TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        layer TEXT NOT NULL DEFAULT 'persistent',
        expires_at TEXT,
        recall_count INTEGER NOT NULL DEFAULT 0,
        last_recalled_at TEXT,
        embedding TEXT,
        metadata_json TEXT,
        citation_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT,
        UNIQUE(user_id, scope_id, key)
      )
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_deleted_at ON user_memory(user_id, deleted_at)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_layer ON user_memory(user_id, scope_id, layer, updated_at DESC)');
    // History keeps the scope of the row it replaced: a memory that was
    // superseded must not lose its belonging when it is read back.
    this.migrateMemoryTable('user_memory_history');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS user_memory_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        scope_identity TEXT NOT NULL,
        scope_label TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        layer TEXT NOT NULL DEFAULT 'persistent',
        expires_at TEXT,
        recall_count INTEGER NOT NULL DEFAULT 0,
        last_recalled_at TEXT,
        embedding TEXT,
        metadata_json TEXT,
        citation_json TEXT NOT NULL,
        event_type TEXT NOT NULL DEFAULT 'superseded',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_history_scope ON user_memory_history(user_id, scope_id, key)');
    this.db.run(
      'CREATE INDEX IF NOT EXISTS idx_user_memory_history_archived_at ON user_memory_history(archived_at DESC)',
    );

    // The parallel learning store is gone: the memory plane has one owner.
    // The tables are dropped from the live database, not only from the code.
    this.db.run('DROP TABLE IF EXISTS zavorth_learning_memory_fts');
    this.db.run('DROP TABLE IF EXISTS zavorth_learning_memory');

    // Nexo Cognitivo - MCC Schema
    this.db.run(`
      CREATE TABLE IF NOT EXISTS mcc_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        embedding TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    this.db.run(`
      CREATE TABLE IF NOT EXISTS mcc_edges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_node_id TEXT NOT NULL,
        target_node_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        UNIQUE(source_node_id, target_node_id, relation_type)
      )
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_mcc_edges_source ON mcc_edges(source_node_id)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_mcc_edges_target ON mcc_edges(target_node_id)');

    this.initialized = true;
  }

  /**
   * Prepares one memory table for the shape the code expects.
   *
   * A table that predates the scope columns cannot be trusted with the facts
   * it holds: the old uniqueness collapsed different scopes onto the same
   * key, so it is recreated empty. A table that already knows the scope only
   * needs the columns added since it was created, and the facts it holds
   * survive: the runtime creates a service per surface, and a surface that
   * wipes the memory of the operator is not a surface.
   */
  private migrateMemoryTable(table: 'user_memory' | 'user_memory_history'): void {
    const columns = this.db
      .all<{ name: string }>(`PRAGMA table_info(${table})`)
      .map((row) => row.name);
    if (columns.length === 0) {
      return;
    }
    if (!columns.includes('scope_id')) {
      this.db.run(`DROP TABLE IF EXISTS ${table}`);
      return;
    }
    if (!columns.includes('citation_json')) {
      this.db.run(
        `ALTER TABLE ${table} ADD COLUMN citation_json TEXT NOT NULL DEFAULT '{}'`,
      );
    }
  }

  public async remember(
    userId: string,
    key: string,
    value: string,
    category = 'general',
    options: MemoryRememberOptions,
  ): Promise<void> {
    // Fail closed before the database is touched: a fact without evidence is
    // refused, never stored and repaired later. A caller that forgets the
    // options object receives the same explicit refusal.
    const citation = validateMemoryCitation(options?.citation);
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const normalizedValue = stripMemoryScaffolding(value);
    const normalizedCategory = category.trim().toLowerCase() || 'general';
    const scopeId = requireScopeId(options.scopeId);
    // The identity and the label describe the scope; when the caller does not
    // name them, the scope id itself is the truthful answer.
    const scopeIdentity = optionalScopeText(options.scopeIdentity) ?? scopeId;
    const scopeLabel = optionalScopeText(options.scopeLabel) ?? scopeId;

    if (!normalizedKey || !normalizedValue) {
      throw new Error('Memory key and value must be filled in.');
    }

    const encryptedValue = this.secureStorage.encryptString(normalizedValue);
    const embedding = await this.resolveEmbedding(options.embedding, [
      normalizedKey,
      normalizedCategory,
      normalizedValue,
    ]);
    const metadataJson = options.metadata ? JSON.stringify(options.metadata) : null;
    const citationJson = JSON.stringify(citation);
    const now = this.now().toISOString();
    const layer: MemoryLayer = options.layer === 'session' ? 'session' : 'persistent';
    const expiresAt = options.expiresAt || null;

    const existing = this.db.get<MemoryEntry>(
      'SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?',
      [userId, scopeId, normalizedKey],
    );

    if (existing) {
      const existingValue = this.secureStorage.decryptString(existing.value) || '';
      const existingCategory =
        String(existing.category || '')
          .trim()
          .toLowerCase() || 'general';
      const existingLayer = existing.layer === 'session' ? 'session' : 'persistent';
      // A session fact is archived on every rewrite, even when the text is
      // the same: the repetition across sessions is the signal the dream
      // sweep promotes on, and the history is where that signal lives.
      if (existingLayer === 'session'
        || existingLayer !== layer
        || existingValue !== normalizedValue
        || existingCategory !== normalizedCategory) {
        this.archiveEntry(existing, 'superseded');
      }
      // Re-write clears soft-delete (undelete on remember)
      this.db.run(
        'UPDATE user_memory SET value = ?, category = ?, layer = ?, expires_at = ?, embedding = ?, updated_at = ?, deleted_at = NULL, metadata_json = COALESCE(?, metadata_json), citation_json = ?, scope_identity = ?, scope_label = ? WHERE user_id = ? AND scope_id = ? AND key = ?',
        [encryptedValue, normalizedCategory, layer, expiresAt, embedding, now, metadataJson, citationJson, scopeIdentity, scopeLabel, userId, scopeId, normalizedKey],
      );
    } else {
      this.db.run(
        'INSERT INTO user_memory (user_id, scope_id, scope_identity, scope_label, key, value, category, layer, expires_at, recall_count, embedding, created_at, updated_at, deleted_at, metadata_json, citation_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, ?, ?)',
        [userId, scopeId, scopeIdentity, scopeLabel, normalizedKey, encryptedValue, normalizedCategory, layer, expiresAt, embedding, now, now, metadataJson, citationJson],
      );
    }

    // The receipt of the write: the scope it belongs to, the session it came
    // from and how sure the classification was. A write never fails because
    // of its receipt, but a write without one is visible to the doctor. The
    // receipt repeats the citation that the row already carries, so the
    // audit trail names the same event the row names.
    this.writeProvenanceReceipt({
      userId,
      key: normalizedKey,
      value: normalizedValue,
      category: normalizedCategory,
      scopeId,
      metadata: options.metadata ?? null,
      citation,
    });
  }

  /**
   * Records the provenance of a memory write. The receipt is what makes the
   * write auditable: without it, the doctor sees a fact with no proof of
   * where it came from.
   */
  private writeProvenanceReceipt(input: {
    userId: string;
    key: string;
    value: string;
    category: string;
    scopeId: string;
    metadata: Record<string, unknown> | null;
    citation: MemoryCitation;
  }): void {
    try {
      const metadata = input.metadata ?? {};
      const decision = isRecord(metadata.scopeDecision) ? metadata.scopeDecision : null;
      const confidence = typeof decision?.confidence === 'number' ? decision.confidence : undefined;
      writeGovernedMemoryProvenance({
        userId: input.userId,
        key: input.key,
        value: input.value,
        category: input.category,
        scopeId: input.scopeId,
        sessionId: typeof metadata.sessionId === 'string' ? metadata.sessionId : null,
        surface: typeof metadata.surface === 'string' ? metadata.surface : null,
        eventId: input.citation.eventIds[0],
        confidence,
      });
    } catch (error: unknown) {
      // The receipt never blocks the write: the memory is already stored, and
      // the doctor reports the missing receipt instead.
      logger.warn('[Memory] The provenance of the memory was not recorded', error);
    }
  }

  public async recall(userId: string, key: string, scopeIds: string[]): Promise<string | null> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const scopes = requireScopeIds(scopeIds);
    const placeholders = scopes.map(() => '?').join(', ');
    const entry = this.db.get<MemoryEntry>(
      `SELECT * FROM user_memory WHERE user_id = ? AND scope_id IN (${placeholders}) AND key = ?`,
      [userId, ...scopes, normalizedKey],
    );
    return entry ? this.mapEntry(entry).value : null;
  }

  public async listAll(userId: string, options: MemoryListOptions): Promise<MemoryEntry[]> {
    await this.init();
    const limit = Math.max(1, Math.min(Number(options.limit) || 50, 200));
    const rows = this.readScopedWindow({
      userId,
      scopeIds: requireScopeIds(options.scopeIds),
      layer: memoryLayerOf(options.layer),
      includeDeleted: options.includeDeleted === true,
      limit,
    });
    return this.filterEntriesByCategory(rows, options.category);
  }

  public async listRelevant(
    userId: string,
    query: string,
    limit: number = 8,
    options: MemoryListOptions,
  ): Promise<MemoryEntry[]> {
    const scored = await this.listRelevantWithScores(userId, query, limit, options);
    return scored.map((item) => item.entry);
  }

  /**
   * The candidates of a recall, with the score that made them candidates.
   *
   * The score is part of the result because the ranking policy of the plane
   * (decay, earned importance, semantic blend) needs it: a caller that
   * re-ranks must not have to guess why a row was served. The lexical score
   * travels with it, so a caller that owns the embedding capability can rank
   * the candidates by the vector without letting the vector decide who is a
   * candidate at all.
   */
  public async listRelevantWithScores(
    userId: string,
    query: string,
    limit: number = 8,
    options: MemoryListOptions,
  ): Promise<Array<{ entry: MemoryEntry; score: number; lexicalScore: number }>> {
    await this.init();
    const normalizedQuery = String(query || '')
      .trim()
      .toLowerCase();
    if (!normalizedQuery) {
      return [];
    }

    const queryTokens = this.extractSemanticTokens(normalizedQuery);
    if (queryTokens.length === 0) {
      return [];
    }

    const queryEmbedding = options.queryEmbedding === undefined
      ? await this.generateEmbedding(normalizedQuery)
      : (options.queryEmbedding ? [...options.queryEmbedding] : null);
    const includeDeleted = options.includeDeleted === true;
    const entries = this.readScopedWindow({
      userId,
      scopeIds: requireScopeIds(options.scopeIds),
      layer: memoryLayerOf(options.layer),
      includeDeleted,
      limit: RECALL_WINDOW,
    });

    const filtered = this.filterEntriesByCategory(entries, options.category);

    return filtered
      .map((entry) => {
        const lexicalScore = this.lexicalScoreOf(entry, queryTokens);
        return {
          entry,
          lexicalScore,
          score: this.scoreMemoryEntry(entry, queryTokens, queryEmbedding, lexicalScore),
        };
      })
      .filter((item) => item.score > 0.45)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  }

  /**
   * The facts of one layer, newest first.
   *
   * The scope is always required. The user may be omitted only by a
   * maintenance sweep of the whole profile, which reads every user inside the
   * scopes it owns and never outside them.
   */
  public async listByLayer(options: {
    userId?: string | null;
    scopeIds: string[];
    layer: MemoryLayer;
    sinceIso?: string | null;
    limit?: number;
  }): Promise<MemoryEntry[]> {
    await this.init();
    const scopes = requireScopeIds(options.scopeIds);
    const limit = Math.max(1, Math.min(Number(options.limit ?? 500), 2000));
    const since = options.sinceIso ?? null;
    const placeholders = scopes.map(() => '?').join(', ');
    const params: unknown[] = options.userId ? [options.userId] : [];
    params.push(...scopes, options.layer, since, since, limit);
    return this.db
      .all<MemoryEntry>(
        `SELECT * FROM user_memory
         WHERE ${options.userId ? 'user_id = ?' : '1 = 1'}
           AND scope_id IN (${placeholders})
           AND layer = ?
           AND (deleted_at IS NULL OR deleted_at = '')
           AND (? IS NULL OR updated_at >= ?)
         ORDER BY updated_at DESC
         LIMIT ?`,
        params,
      )
      .map((entry) => this.mapEntry(entry));
  }

  /**
   * The versions a fact superseded, newest first.
   *
   * The history is the memory of the repetitions: a fact learned in three
   * sessions keeps three versions, and the dream sweep reads them to know how
   * often the fact came back.
   */
  public async listHistoryForLayer(options: {
    userId?: string | null;
    scopeIds: string[];
    layer: MemoryLayer;
    limit?: number;
  }): Promise<MemoryEntry[]> {
    await this.init();
    const scopes = requireScopeIds(options.scopeIds);
    const limit = Math.max(1, Math.min(Number(options.limit ?? 500), 2000));
    const placeholders = scopes.map(() => '?').join(', ');
    const params: unknown[] = options.userId ? [options.userId] : [];
    params.push(...scopes, options.layer, limit);
    return this.db
      .all<MemoryEntry>(
        `SELECT * FROM user_memory_history
         WHERE ${options.userId ? 'user_id = ?' : '1 = 1'}
           AND scope_id IN (${placeholders})
           AND layer = ?
         ORDER BY archived_at DESC, updated_at DESC
         LIMIT ?`,
        params,
      )
      .map((entry) => this.mapEntry(entry));
  }

  /** Whether a fact exists in one of the scopes. */
  public async exists(userId: string, key: string, scopeIds: string[]): Promise<boolean> {
    await this.init();
    const scopes = requireScopeIds(scopeIds);
    const placeholders = scopes.map(() => '?').join(', ');
    const row = this.db.get<{ id: number }>(
      `SELECT id FROM user_memory WHERE user_id = ? AND scope_id IN (${placeholders}) AND key = ?`,
      [userId, ...scopes, key.trim().toLowerCase()],
    );
    return Boolean(row);
  }

  /**
   * Removes the facts whose time is over.
   *
   * An expired fact is archived before it is deleted: the doctor still has to
   * be able to say what the plane held and when it died.
   */
  public async pruneExpired(nowIso: string): Promise<number> {
    await this.init();
    const expired = this.db.all<{ id: number }>(
      `SELECT id FROM user_memory
       WHERE expires_at IS NOT NULL AND expires_at != '' AND expires_at <= ?`,
      [nowIso],
    );
    for (const row of expired) {
      const entry = this.db.get<MemoryEntry>('SELECT * FROM user_memory WHERE id = ?', [row.id]);
      if (entry) {
        this.archiveEntry(entry, 'expired');
      }
      this.db.run('DELETE FROM user_memory WHERE id = ?', [row.id]);
    }
    return expired.length;
  }

  /**
   * Counts one more recall of a fact.
   *
   * Importance is earned by being useful: the counter is the only source of
   * it, and it lives in a column so two concurrent recalls cannot lose one.
   * The date travels with the counter, because the question the plane asks
   * about a fact is not "how often was it useful" but "how long ago was it
   * useful at all".
   */
  public async bumpRecallCount(userId: string, key: string, scopeIds: string[]): Promise<boolean> {
    await this.init();
    const scopes = requireScopeIds(scopeIds);
    const placeholders = scopes.map(() => '?').join(', ');
    this.db.run(
      `UPDATE user_memory SET recall_count = recall_count + 1, last_recalled_at = ?
       WHERE user_id = ? AND scope_id IN (${placeholders}) AND key = ?`,
      [this.now().toISOString(), userId, ...scopes, key.trim().toLowerCase()],
    );
    return true;
  }

  /** How many facts of each layer the plane holds inside the scopes. */
  public async countByLayer(options: {
    userId?: string | null;
    scopeIds: string[];
  }): Promise<Record<MemoryLayer, number>> {
    await this.init();
    const scopes = requireScopeIds(options.scopeIds);
    const placeholders = scopes.map(() => '?').join(', ');
    const params: unknown[] = options.userId ? [options.userId] : [];
    params.push(...scopes);
    const rows = this.db.all<{ layer: string; total: number }>(
      `SELECT layer, COUNT(*) AS total FROM user_memory
       WHERE ${options.userId ? 'user_id = ?' : '1 = 1'}
         AND scope_id IN (${placeholders})
         AND (deleted_at IS NULL OR deleted_at = '')
       GROUP BY layer`,
      params,
    );
    const counts: Record<MemoryLayer, number> = { session: 0, persistent: 0 };
    for (const row of rows) {
      if (row.layer === 'session' || row.layer === 'persistent') {
        counts[row.layer] = Number(row.total) || 0;
      }
    }
    return counts;
  }

  public async listHistory(
    userId: string,
    scopeIds: string[],
    limit: number = 50,
  ): Promise<MemoryEntry[]> {
    await this.init();
    const scopes = requireScopeIds(scopeIds);
    return this.db
      .all<MemoryEntry>(
        `SELECT * FROM user_memory_history WHERE user_id = ? AND scope_id IN (${scopes
          .map(() => '?')
          .join(', ')}) ORDER BY archived_at DESC, updated_at DESC LIMIT ?`,
        [userId, ...scopes, limit],
      )
      .map((entry) => this.mapEntry(entry));
  }

  public async listHistoricalRelevant(
    userId: string,
    scopeIds: string[],
    query: string,
    limit: number = 8,
  ): Promise<MemoryEntry[]> {
    await this.init();
    const normalizedQuery = String(query || '')
      .trim()
      .toLowerCase();
    if (!normalizedQuery) {
      return [];
    }

    const queryTokens = this.extractSemanticTokens(normalizedQuery);
    if (queryTokens.length === 0) {
      return [];
    }

    const scopes = requireScopeIds(scopeIds);
    const queryEmbedding = this.buildEmbedding(normalizedQuery);
    const entries = this.db
      .all<MemoryEntry>(
        `SELECT * FROM user_memory_history WHERE user_id = ? AND scope_id IN (${scopes
          .map(() => '?')
          .join(', ')}) ORDER BY archived_at DESC, updated_at DESC LIMIT 120`,
        [userId, ...scopes],
      )
      .map((entry) => this.mapEntry(entry));

    return entries
      .map((entry) => {
        const lexicalScore = this.lexicalScoreOf(entry, queryTokens);
        return {
          entry,
          score: this.scoreMemoryEntry(entry, queryTokens, queryEmbedding, lexicalScore),
        };
      })
      .filter((item) => item.score > 0.2)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit)
      .map((item) => item.entry);
  }

  /**
   * Hard delete: archive to history and remove the active row.
   * The scope that actually holds the key is the one that is erased, so a
   * "forget this" from the user reaches the memory wherever it lives in the
   * ladder.
   */
  public async forget(userId: string, key: string, scopeIds: string[]): Promise<boolean> {
    const owningScope = await this.findOwningScope(userId, key, scopeIds);
    if (!owningScope) {
      return false;
    }
    return this.hardDelete(userId, key, owningScope);
  }

  /** The scope that holds a key, most specific first. */
  private async findOwningScope(
    userId: string,
    key: string,
    scopeIds: string[],
  ): Promise<string | null> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const scopes = requireScopeIds(scopeIds);
    for (const scope of scopes) {
      const entry = this.db.get<{ id: number }>(
        'SELECT id FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?',
        [userId, scope, normalizedKey],
      );
      if (entry) {
        return scope;
      }
    }
    return null;
  }

  /** mark deleted without removing the row. */
  public async softDelete(userId: string, key: string, scopeId: string): Promise<boolean> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const normalizedScope = requireScopeId(scopeId);
    const existing = this.db.get<MemoryEntry>(
      "SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ? AND (deleted_at IS NULL OR deleted_at = '')",
      [userId, normalizedScope, normalizedKey],
    );
    if (!existing) return false;
    const now = new Date().toISOString();
    this.db.run(
      'UPDATE user_memory SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND scope_id = ? AND key = ?',
      [now, now, userId, normalizedScope, normalizedKey],
    );
    return true;
  }

  /** clear soft-delete marker. */
  public async restore(userId: string, key: string, scopeId: string): Promise<boolean> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const normalizedScope = requireScopeId(scopeId);
    const existing = this.db.get<MemoryEntry>(
      "SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ? AND deleted_at IS NOT NULL AND deleted_at != ''",
      [userId, normalizedScope, normalizedKey],
    );
    if (!existing) return false;
    this.db.run(
      'UPDATE user_memory SET deleted_at = NULL, updated_at = ? WHERE user_id = ? AND scope_id = ? AND key = ?',
      [new Date().toISOString(), userId, normalizedScope, normalizedKey],
    );
    return true;
  }

  /** permanent removal (archive + delete). */
  public async hardDelete(userId: string, key: string, scopeId: string): Promise<boolean> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const normalizedScope = requireScopeId(scopeId);
    const existing = this.db.get<MemoryEntry>(
      'SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?',
      [userId, normalizedScope, normalizedKey],
    );
    if (!existing) return false;
    this.archiveEntry(existing, 'forgotten');
    this.db.run('DELETE FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?', [
      userId,
      normalizedScope,
      normalizedKey,
    ]);
    return true;
  }

  public async getByKey(
    userId: string,
    key: string,
    scopeId: string,
    options: { includeDeleted?: boolean } = {},
  ): Promise<MemoryEntry | null> {
    await this.init();
    const normalizedKey = key.trim().toLowerCase();
    const entry = this.db.get<MemoryEntry>(
      'SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?',
      [userId, requireScopeId(scopeId), normalizedKey],
    );
    if (!entry) return null;
    if (!options.includeDeleted && entry.deleted_at) return null;
    return this.mapEntry(entry);
  }

  public async getMemoryContext(
    userId: string,
    scopeIds: string[],
    currentMessage: string = '',
  ): Promise<string> {
    await this.init();
    const scopes = requireScopeIds(scopeIds);
    const scopePlaceholders = scopes.map(() => '?').join(', ');
    const recentEntries = this.db
      .all<MemoryEntry>(
        `SELECT * FROM user_memory WHERE user_id = ? AND scope_id IN (${scopePlaceholders}) AND (deleted_at IS NULL OR deleted_at = '') ORDER BY updated_at DESC LIMIT 20`,
        [userId, ...scopes],
      )
      .map((entry) => this.mapEntry(entry));

    if (recentEntries.length === 0) {
      return '';
    }

    const relevantEntries = currentMessage
      ? await this.listRelevant(userId, currentMessage, 6, { scopeIds: scopes })
      : [];
    const renderedRelevant = relevantEntries.map((entry) => this.renderMemoryContextLine(entry)).join('\n');
    const renderedRecent = recentEntries
      .filter((entry) => !relevantEntries.some((relevant) => relevant.id === entry.id))
      .slice(0, 8)
      .map((entry) => this.renderMemoryContextLine(entry))
      .join('\n');

    const sections: string[] = [];
    if (renderedRelevant) {
      sections.push('Most relevant memories for this conversation:');
      sections.push(renderedRelevant);
    }
    if (renderedRecent) {
      sections.push('Memorys recentes:');
      sections.push(renderedRecent);
    }

    return `\n\n${buildUntrustedContextBlock('PERSISTENT USER MEMORY:', sections)}`;
  }

  public async autoExtract(
    userId: string,
    scopeId: string,
    userMessage: string,
    botResponse: string,
    options: { persist?: boolean } = {},
  ): Promise<AutoExtractResult> {
    const normalizedScope = requireScopeId(scopeId);
    // Prefer user text for draft candidates to reduce model-poisoned memory.
    const candidates = this.extractMemoryCandidates(userMessage, '');
    if (!options.persist) {
      if (candidates.length > 0) {
        this.draftStore.addCandidates({
          userId,
          scopeId: normalizedScope,
          candidates,
          source: 'auto-extract',
        });
      }
      return {
        candidates,
        persisted: false,
        mode: 'draft-only',
      };
    }
    // Explicit opt-in path only; still stores under draft_ category for audit.
    for (const candidate of candidates) {
      const category = candidate.category.startsWith('draft_')
        ? candidate.category
        : `draft_${candidate.category || 'general'}`;
      await this.remember(userId, candidate.key, candidate.value, category, {
        scopeId: normalizedScope,
        // The candidate was extracted from the operator's own message, so the
        // message is the evidence. It is addressed by content: a clock reading
        // would name the moment of the write, not the text that justified it.
        citation: createMemoryCitation({
          origin: 'owner',
          eventIds: [`auto-extract:${contentDigest(userMessage)}`],
          references: ['surface:memory-auto-extract', `scope:${normalizedScope}`, `key:${candidate.key}`],
        }),
      });
      try {
        writeGovernedMemoryProvenance({
          userId,
          key: candidate.key,
          value: candidate.value,
          category,
          scopeId: normalizedScope,
          surface: 'memory-auto-extract',
          eventId: `auto-extract:${contentDigest(userMessage)}`,
          confidence: 0.5,
        });
      } catch (error: unknown) {
        logger.warn('[Memory] The provenance of the extracted memory was not recorded', error);
      }
    }
    return {
      candidates,
      persisted: candidates.length > 0,
      mode: 'persist',
    };
  }

  public listMemoryDrafts(userId?: string) {
    return this.draftStore.list(userId, 'pending');
  }

  public async promoteMemoryDraft(id: string, options: { actorUserId?: string } = {}) {
    const item = this.draftStore.getById(id);
    if (!item || item.status !== 'pending') return null;
    if (options.actorUserId && item.userId !== options.actorUserId) return null;
    // The draft carries the scope it was captured in, so a promotion never
    // relocates a memory to a scope it was never observed in.
    await this.remember(item.userId, item.key, item.value, item.category, {
      scopeId: requireScopeId(item.scopeId),
      // The draft is the evidence: it holds the captured text and the scope
      // it was observed in, and its id names the exact draft promoted.
      citation: createMemoryCitation({
        origin: 'owner',
        eventIds: [`memory-draft:${id}`],
        references: ['surface:memory-draft-promote', `scope:${requireScopeId(item.scopeId)}`, `key:${item.key}`],
      }),
    });
    try {
      writeGovernedMemoryProvenance({
        userId: item.userId,
        key: item.key,
        value: item.value,
        category: item.category,
        scopeId: requireScopeId(item.scopeId),
        surface: 'memory-draft-promote',
        eventId: `memory-draft:${id}`,
        confidence: 0.75,
      });
    } catch (error: unknown) {
      logger.warn('[Memory] The provenance of the promoted memory was not recorded', error);
    }
    return this.draftStore.promote(id, { actorUserId: options.actorUserId || item.userId });
  }

  public forgetMemoryDraft(id: string, options: { actorUserId?: string } = {}) {
    return this.draftStore.forget(id, options);
  }

  /**
   * The newest facts of the scopes of a read.
   *
   * Every scope is read on its own, and the facts are merged afterwards.
   *
   * One query over many scopes asks SQLite to sort every fact of the
   * operator before it may return the newest ones: the sort grows with the
   * plane, and a profile that holds a hundred thousand facts pays for it on
   * every read. One query per scope walks the index of that scope and stops
   * as soon as the window is full, so the read costs the window and not the
   * plane.
   *
   * The merge keeps the truth of the order: the newest facts of the read are
   * the newest facts of the scopes, and the window of each scope is wide
   * enough to hold every fact that could belong to it - a fact that is not
   * among the newest of its own scope cannot be among the newest of the
   * read.
   */
  private readScopedWindow(input: {
    userId: string;
    scopeIds: readonly string[];
    layer: MemoryLayer | null;
    includeDeleted: boolean;
    limit: number;
  }): MemoryEntry[] {
    const rows: MemoryEntry[] = [];
    for (const scopeId of input.scopeIds) {
      const params: unknown[] = [input.userId, scopeId];
      let sql = 'SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ?';
      if (!input.includeDeleted) {
        sql += " AND (deleted_at IS NULL OR deleted_at = '')";
      }
      if (input.layer) {
        sql += ' AND layer = ?';
        params.push(input.layer);
      }
      sql += ' ORDER BY updated_at DESC LIMIT ?';
      params.push(input.limit);
      rows.push(...this.db.all<MemoryEntry>(sql, params));
    }

    rows.sort(compareByRecency);
    return rows.slice(0, input.limit).map((entry) => this.mapEntry(entry));
  }

  private mapEntry(entry: MemoryEntry): MemoryEntry {
    return {
      ...entry,
      value: this.secureStorage.decryptString(entry.value) || '',
      deleted_at: entry.deleted_at || null,
      metadata_json: entry.metadata_json || null,
      layer: entry.layer === 'session' ? 'session' : 'persistent',
      expires_at: entry.expires_at || null,
      recall_count: Number(entry.recall_count || 0),
      last_recalled_at: entry.last_recalled_at || null,
    };
  }

  private filterEntriesByCategory(entries: MemoryEntry[], category?: string | string[] | null): MemoryEntry[] {
    if (category === undefined || category === null) return entries;
    const wanted = (Array.isArray(category) ? category : [category])
      .map((c) => String(c).trim().toLowerCase())
      .filter(Boolean);
    if (wanted.length === 0) return entries;
    return entries.filter((entry) => wanted.includes(String(entry.category || 'general').toLowerCase()));
  }

  public parseMetadata(entry: MemoryEntry): Record<string, unknown> {
    if (!entry.metadata_json) return {};
    try {
      const parsed = JSON.parse(entry.metadata_json);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  private renderMemoryContextLine(entry: MemoryEntry): string {
    const category = sanitizeTrustPlaneText(entry.category, { maxChars: 64 });
    const key = sanitizeTrustPlaneText(entry.key, { maxChars: 96 });
    const value = sanitizeTrustPlaneText(entry.value, { maxChars: 1000 });
    return `- [${category}] ${key}: ${value}`;
  }

  private archiveEntry(entry: MemoryEntry, eventType: 'superseded' | 'forgotten' | 'expired'): void {
    this.db.run(
      `INSERT INTO user_memory_history (
        user_id,
        scope_id,
        scope_identity,
        scope_label,
        key,
        value,
        category,
        layer,
        expires_at,
        recall_count,
        last_recalled_at,
        embedding,
        metadata_json,
        citation_json,
        event_type,
        created_at,
        updated_at,
        archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.user_id,
        entry.scope_id,
        entry.scope_identity,
        entry.scope_label,
        entry.key,
        entry.value,
        entry.category,
        entry.layer === 'session' ? 'session' : 'persistent',
        entry.expires_at || null,
        Number(entry.recall_count || 0),
        entry.last_recalled_at || null,
        entry.embedding || null,
        entry.metadata_json || null,
        entry.citation_json || null,
        eventType,
        entry.created_at,
        entry.updated_at,
        new Date().toISOString(),
      ],
    );
  }

  private extractMemoryCandidates(userMessage: string, _botResponse: string): MemoryCandidate[] {
    const candidates: MemoryCandidate[] = [];
    const text = String(userMessage || '').trim();
    if (!text) return candidates;
    const prefIndex = text.toLowerCase().indexOf('prefer ');
    if (prefIndex !== -1) {
      const value = text.slice(prefIndex + 7).replace(/[.]+$/, '').trim();
      if (value) {
        candidates.push({ key: 'preference', value, category: 'preference' });
      }
    }
    return candidates;
  }

  private extractSemanticTokens(text: string): string[] {
    return Array.from(
      new Set(
        this.tokenizeSemanticText(text)
          .filter((token) => token.length >= 3),
      ),
    );
  }

  private tokenizeSemanticText(text: string): string[] {
    const tokens: string[] = [];
    let current = '';
    for (const char of String(text || '').toLowerCase().normalize('NFD')) {
      if (char >= '\u0300' && char <= '\u036f') {
        continue;
      }
      if (this.isSemanticTokenChar(char)) {
        current += char;
        continue;
      }
      if (current) tokens.push(current);
      current = '';
    }
    if (current) tokens.push(current);
    return tokens;
  }

  private isSemanticTokenChar(char: string): boolean {
    if (!char) return false;
    return char.toLocaleLowerCase() !== char.toLocaleUpperCase()
      || (char >= '0' && char <= '9')
      || char === '_'
      || char === ':'
      || char === '/'
      || char === '\\'
      || char === '.'
      || char === '-';
  }

  /** The lexical score of a fact for a query: the words they share. */
  private lexicalScoreOf(entry: MemoryEntry, queryTokens: string[]): number {
    const haystack = `${entry.key} ${entry.value} ${entry.category}`.toLowerCase();
    let lexicalScore = 0;

    for (const token of queryTokens) {
      if (haystack.includes(token)) {
        lexicalScore += token.length >= 8 ? 1.5 : 1;
      }
    }

    return lexicalScore;
  }

  /**
   * The score of a fact for a query.
   *
   * The vector adds evidence; it never removes it. A negative similarity
   * means "not similar", not "less true": a fact that answers the question
   * must not be dropped because a vector of another space said no.
   */
  private scoreMemoryEntry(
    entry: MemoryEntry,
    queryTokens: string[],
    queryEmbedding: number[] | null,
    lexicalScore: number,
  ): number {
    const storedEmbedding = queryEmbedding ? this.parseEmbedding(entry.embedding) : null;
    const vectorScore = storedEmbedding
      ? Math.max(0, this.cosineSimilarity(queryEmbedding ?? [], storedEmbedding))
      : 0;

    let score = lexicalScore * 0.3 + vectorScore * 10;

    if (score <= 0) {
      return 0;
    }

    const updatedAt = Date.parse(entry.updated_at || entry.created_at || '');
    if (!Number.isNaN(updatedAt)) {
      // Freshness follows the service clock, never the wall clock: a memory
      // plane with an injected clock must rank deterministically.
      const ageDays = Math.max(0, (this.now().getTime() - updatedAt) / (1000 * 60 * 60 * 24));
      score += ageDays < 7 ? 0.5 : ageDays < 30 ? 0.2 : 0;
    }

    return score;
  }

  private buildEmbedding(text: string): number[] {
    const vector = Array.from({ length: VECTOR_DIMENSIONS }, () => 0);
    const normalized = String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const tokens = this.extractSemanticTokens(normalized);
    const grams = this.extractCharacterGrams(normalized);

    for (const token of [...tokens, ...grams]) {
      const hash = this.hashToken(token);
      const index = hash % VECTOR_DIMENSIONS;
      const sign = (hash & 1) === 0 ? 1 : -1;
      vector[index] += sign * Math.max(1, Math.min(token.length, 6));
    }

    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    if (!norm) {
      return vector;
    }

    return vector.map((value) => Number((value / norm).toFixed(6)));
  }

  private extractCharacterGrams(text: string): string[] {
    const compact = collapseWhitespace(String(text || ''))
      .trim();
    const grams: string[] = [];

    for (let index = 0; index < compact.length - 2; index += 1) {
      const gram = compact.slice(index, index + 3);
      if (/\w/.test(gram)) {
        grams.push(gram);
      }
    }

    return grams.slice(0, 128);
  }

  private hashToken(token: string): number {
    let hash = 2166136261;
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash >>> 0);
  }

  private cosineSimilarity(left: number[], right: number[]): number {
    if (left.length !== right.length || left.length === 0) {
      return 0;
    }

    let dot = 0;
    let leftNorm = 0;
    let rightNorm = 0;
    for (let index = 0; index < left.length; index += 1) {
      dot += left[index] * right[index];
      leftNorm += left[index] * left[index];
      rightNorm += right[index] * right[index];
    }

    if (!leftNorm || !rightNorm) {
      return 0;
    }

    return dot / Math.sqrt(leftNorm * rightNorm);
  }

  /**
   * The vector the store persists for a fact.
   *
   * A caller that owns the embedding capability decides the vector: the store
   * persists it as it is, so the vector of the query and the vector of the
   * fact always come from the same capability.
   */
  private async resolveEmbedding(
    provided: readonly number[] | null | undefined,
    parts: readonly string[],
  ): Promise<string | null> {
    if (provided === null) {
      return null;
    }
    if (provided !== undefined) {
      return provided.length ? this.serializeEmbedding([...provided]) : null;
    }
    const vector = await this.generateEmbedding(parts.join('\n'));
    return this.serializeEmbedding(vector);
  }

  private async generateEmbedding(text: string): Promise<number[]> {
    if (
      (!this.hasCustomEmbeddingService && Boolean(process.env.JEST_WORKER_ID)) ||
      !VectorEmbeddingService.isConfigured()
    ) {
      return this.buildEmbedding(text);
    }

    try {
      return await this.embeddingService.generate(text);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('No semantic embedding provider available')) {
        if (!MemoryService.semanticFallbackNotified) {
          MemoryService.semanticFallbackNotified = true;
          logger.info('[Memory] No semantic embedding provider configured; using local deterministic vector fallback.');
        }
      } else {
        logger.warn('[Memory] creation failed', error);
      }
      return this.buildEmbedding(text);
    }
  }

  private serializeEmbedding(vector: number[]): string {
    return JSON.stringify(vector);
  }

  private parseEmbedding(value: string | null | undefined): number[] | null {
    const raw = String(value || '').trim();
    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return null;
      }

      const vector = parsed.map((item) => Number(item)).filter((item) => Number.isFinite(item));
      return vector.length === VECTOR_DIMENSIONS ? vector : null;
    } catch (error: unknown) {
      logger.warn('[Memory] JSON parse failed', error);
      return null;
    }
  }
}

/**
 * The content address of a text. A citation that names the exact text that
 * justified a fact is verifiable; one that names the moment the write
 * happened proves nothing.
 */
function contentDigest(value: string): string {
  return createHash('sha256').update(String(value || ''), 'utf8').digest('hex').slice(0, 16);
}

function requireScopeId(scope: string | null | undefined): string {
  const normalized = String(scope ?? '').trim();
  if (!normalized) {
    throw new Error(
      'Memory requires a scope: an unscoped read or write would expose one project\'s memory to every other project.',
    );
  }
  return normalized;
}

/**
 * The scopes a read may touch. Empty is rejected: a read without a scope is
 * an invalid query, never "everything the user ever said".
 */
function requireScopeIds(scopeIds: readonly string[] | null | undefined): string[] {
  const normalized = (scopeIds ?? [])
    .map((scope) => String(scope ?? '').trim())
    .filter((scope) => scope.length > 0);
  if (normalized.length === 0) {
    throw new Error(
      'Memory read requires a scope: an unscoped read would expose one project\'s memory to every other project.',
    );
  }
  return Array.from(new Set(normalized));
}

function optionalScopeText(value: string | null | undefined): string | null {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

/** A plain object, the only shape a metadata bag can have. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The layer a read may touch. Absent: both layers.
 *
 * The name of the layer is checked here, once: a layer that does not exist
 * is no layer at all, never a layer that silently matches nothing.
 */
function memoryLayerOf(layer: MemoryLayer | null | undefined): MemoryLayer | null {
  return layer === 'session' || layer === 'persistent' ? layer : null;
}

/**
 * The newest fact first.
 *
 * The timestamps are ISO strings of the same shape, so their order is the
 * order of the instants. The id breaks the tie: two facts written in the
 * same instant keep a stable order, and the read does not shuffle between
 * two calls.
 */
function compareByRecency(left: MemoryEntry, right: MemoryEntry): number {
  const leftStamp = String(left.updated_at || left.created_at || '');
  const rightStamp = String(right.updated_at || right.created_at || '');
  if (leftStamp !== rightStamp) {
    return leftStamp < rightStamp ? 1 : -1;
  }
  return Number(right.id || 0) - Number(left.id || 0);
}
