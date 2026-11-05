import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { buildUntrustedContextBlock, sanitizeTrustPlaneText } from '../../../../contracts/security/TrustPlaneTextContract.js';
import { SecureStorageService } from '../../../../application/services/SecureStorageService.js';
import { VectorEmbeddingService } from '../../../../domain/memory/infrastructure/embeddings/VectorEmbeddingService.js';
import { MemoryDraftStoreService } from '../../application/MemoryDraftStoreService.js';
import { writeGovernedMemoryProvenance } from '../../application/AgentProvenanceMemoryBridge.js';
import { stripMemoryScaffolding } from '../../application/services/MemoryIngestionHygiene.js';
import { logger } from '../../../../logger.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
const VECTOR_DIMENSIONS = 768;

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
  /** Scope identity this memory belongs to. Never null: an unscoped row does not exist. */
  scope_id: string;
  /** The identity the scope was resolved from (project id, remote signature, path hash). */
  scope_identity: string;
  /** Human-readable scope label, for display only. */
  scope_label: string;
}

export type MemoryRememberOptions = {
  metadata?: Record<string, unknown> | null;
  /** Scope the memory belongs to. Required: writing without a scope is rejected. */
  scopeId: string;
  /** Scope identity the scope was resolved from. */
  scopeIdentity?: string | null;
  /** Scope label for display. */
  scopeLabel?: string | null;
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
  private db!: Database;
  private initialized = false;
  private secureStorage = new SecureStorageService();
  private embeddingService: EmbeddingGenerator;
  private hasCustomEmbeddingService: boolean;
  private draftStore: MemoryDraftStoreService;

  constructor(
    options: {
      draftStore?: MemoryDraftStoreService;
      embeddingService?: EmbeddingGenerator;
    } = {},
  ) {
    this.draftStore = options.draftStore || new MemoryDraftStoreService();
    this.hasCustomEmbeddingService = Boolean(options.embeddingService);
    this.embeddingService =
      options.embeddingService ||
      VectorEmbeddingService.createForConfiguredMode() ||
      new VectorEmbeddingService();
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.db = await Database.getInstance();
    // Scope columns are part of the identity contract, so the table is recreated
    // instead of migrated: a row without a scope must not be able to exist, and
    // the previous (user_id, key) uniqueness silently collapsed different scopes
    // onto the same key. See docs/adr/0002-session-context-and-memory-scope.md.
    this.db.run('DROP TABLE IF EXISTS user_memory');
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
        embedding TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT,
        UNIQUE(user_id, scope_id, key)
      )
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_deleted_at ON user_memory(user_id, deleted_at)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC)');
    // History keeps the scope of the row it replaced: a memory that was
    // superseded must not lose its belonging when it is read back.
    this.db.run('DROP TABLE IF EXISTS user_memory_history');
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
        embedding TEXT,
        metadata_json TEXT,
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

  public async remember(
    userId: string,
    key: string,
    value: string,
    category = 'general',
    options: MemoryRememberOptions,
  ): Promise<void> {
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
    const vector = await this.generateEmbedding(`${normalizedKey}\n${normalizedCategory}\n${normalizedValue}`);
    const embedding = this.serializeEmbedding(vector);
    const metadataJson = options.metadata ? JSON.stringify(options.metadata) : null;
    const now = new Date().toISOString();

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
      if (existingValue !== normalizedValue || existingCategory !== normalizedCategory) {
        this.archiveEntry(existing, 'superseded');
      }
      // Re-write clears soft-delete (undelete on remember)
      this.db.run(
        'UPDATE user_memory SET value = ?, category = ?, embedding = ?, updated_at = ?, deleted_at = NULL, metadata_json = COALESCE(?, metadata_json), scope_identity = ?, scope_label = ? WHERE user_id = ? AND scope_id = ? AND key = ?',
        [encryptedValue, normalizedCategory, embedding, now, metadataJson, scopeIdentity, scopeLabel, userId, scopeId, normalizedKey],
      );
    } else {
      this.db.run(
        'INSERT INTO user_memory (user_id, scope_id, scope_identity, scope_label, key, value, category, embedding, created_at, updated_at, deleted_at, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
        [userId, scopeId, scopeIdentity, scopeLabel, normalizedKey, encryptedValue, normalizedCategory, embedding, now, now, metadataJson],
      );
    }

    // The receipt of the write: the scope it belongs to, the session it came
    // from and how sure the classification was. A write never fails because
    // of its receipt, but a write without one is visible to the doctor.
    this.writeProvenanceReceipt({
      userId,
      key: normalizedKey,
      value: normalizedValue,
      category: normalizedCategory,
      scopeId,
      metadata: options.metadata ?? null,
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
    const includeDeleted = options.includeDeleted === true;
    const scopeFilter = userListFilterClause(options);
    const rows = this.db
      .all<MemoryEntry>(
        includeDeleted
          ? `SELECT * FROM user_memory WHERE user_id = ?${scopeFilter.clause} ORDER BY updated_at DESC LIMIT ?`
          : `SELECT * FROM user_memory WHERE user_id = ? AND (deleted_at IS NULL OR deleted_at = '')${scopeFilter.clause} ORDER BY updated_at DESC LIMIT ?`,
        [userId, ...scopeFilter.params, limit],
      )
      .map((entry) => this.mapEntry(entry));
    return this.filterEntriesByCategory(rows, options.category);
  }

  public async listRelevant(
    userId: string,
    query: string,
    limit: number = 8,
    options: MemoryListOptions,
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

    const queryEmbedding = await this.generateEmbedding(normalizedQuery);
    const includeDeleted = options.includeDeleted === true;
    const scopeFilter = userListFilterClause(options);
    const entries = this.db
      .all<MemoryEntry>(
        includeDeleted
          ? `SELECT * FROM user_memory WHERE user_id = ?${scopeFilter.clause} ORDER BY updated_at DESC LIMIT 80`
          : `SELECT * FROM user_memory WHERE user_id = ? AND (deleted_at IS NULL OR deleted_at = '')${scopeFilter.clause} ORDER BY updated_at DESC LIMIT 80`,
        [userId, ...scopeFilter.params],
      )
      .map((entry) => this.mapEntry(entry));

    const filtered = this.filterEntriesByCategory(entries, options.category);

    return filtered
      .map((entry) => ({
        entry,
        score: this.scoreMemoryEntry(entry, queryTokens, queryEmbedding),
      }))
      .filter((item) => item.score > 0.45)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit)
      .map((item) => item.entry);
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
      .map((entry) => ({
        entry,
        score: this.scoreMemoryEntry(entry, queryTokens, queryEmbedding),
      }))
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
      });
      try {
        writeGovernedMemoryProvenance({
          userId,
          key: candidate.key,
          value: candidate.value,
          category,
          scopeId: normalizedScope,
          surface: 'memory-auto-extract',
          eventId: `auto-extract-${Date.now()}`,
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
    });
    try {
      writeGovernedMemoryProvenance({
        userId: item.userId,
        key: item.key,
        value: item.value,
        category: item.category,
        scopeId: requireScopeId(item.scopeId),
        surface: 'memory-draft-promote',
        eventId: `promote-${id}`,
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

  private mapEntry(entry: MemoryEntry): MemoryEntry {
    return {
      ...entry,
      value: this.secureStorage.decryptString(entry.value) || '',
      deleted_at: entry.deleted_at || null,
      metadata_json: entry.metadata_json || null,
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

  private archiveEntry(entry: MemoryEntry, eventType: 'superseded' | 'forgotten'): void {
    this.db.run(
      `INSERT INTO user_memory_history (
        user_id,
        scope_id,
        scope_identity,
        scope_label,
        key,
        value,
        category,
        embedding,
        metadata_json,
        event_type,
        created_at,
        updated_at,
        archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.user_id,
        entry.scope_id,
        entry.scope_identity,
        entry.scope_label,
        entry.key,
        entry.value,
        entry.category,
        entry.embedding || null,
        entry.metadata_json || null,
        eventType,
        entry.created_at,
        entry.updated_at,
        new Date().toISOString(),
      ],
    );
  }

  private extractMemoryCandidates(_userMessage: string, _botResponse: string): MemoryCandidate[] {
    return [];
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

  private scoreMemoryEntry(entry: MemoryEntry, queryTokens: string[], queryEmbedding: number[]): number {
    const haystack = `${entry.key} ${entry.value} ${entry.category}`.toLowerCase();
    let lexicalScore = 0;

    for (const token of queryTokens) {
      if (haystack.includes(token)) {
        lexicalScore += token.length >= 8 ? 1.5 : 1;
      }
    }

    const storedEmbedding = this.parseEmbedding(entry.embedding);
    const vectorScore = storedEmbedding ? this.cosineSimilarity(queryEmbedding, storedEmbedding) : 0;

    let score = lexicalScore * 0.3 + vectorScore * 10;

    if (score <= 0) {
      return 0;
    }

    const updatedAt = Date.parse(entry.updated_at || entry.created_at || '');
    if (!Number.isNaN(updatedAt)) {
      const ageDays = Math.max(0, (Date.now() - updatedAt) / (1000 * 60 * 60 * 24));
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
      logger.warn('[Memory] creation failed', error);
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

  private ensureColumn(tableName: string, columnName: string, definition: string): void {
    const columns = this.db.all<{ name: string }>(`PRAGMA table_info(${tableName})`);
    if (columns.some((column) => column.name === columnName)) {
      return;
    }

    this.db.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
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

function userListFilterClause(options: MemoryListOptions): { clause: string; params: unknown[] } {
  const scopes = requireScopeIds(options.scopeIds);
  return {
    clause: ` AND scope_id IN (${scopes.map(() => '?').join(', ')})`,
    params: scopes,
  };
}
