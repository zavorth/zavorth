import crypto from 'crypto';
import path from 'path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { buildUntrustedContextBlock, sanitizeTrustPlaneText } from '../../../contracts/security/TrustPlaneTextContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
  ZavorthLearningMemoryDecision,
  ZavorthLearningMemoryEntry,
  ZavorthLearningMemoryLayer,
  ZavorthLearningMemoryReceipt,
  ZavorthLearningMemoryRisk,
  ZavorthLearningMemorySearchResult,
  ZavorthSkillMemoryCandidateAssessment,
  MemoryOriginClass,
} from '../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import { resolveMemoryOrigin } from './origin/MemoryOrigin.js';
import {
  createProfileScope,
  createProjectScope,
  createPathScope,
  canonicalScopeId,
} from '../domain/scope/MemoryScope.js';
import { SessionAnchorRegistry } from '../domain/scope/SessionAnchorResolver.js';
import {
  MEMORY_RECALL_POLICY,
  type RankedMemoryRow,
  type RankableMemoryRow,
  type VectorSearchSeam,
  createConfiguredVectorSearch,
  rankMemoryRows,
} from './scoring/MemoryRecallScoring.js';

type MemoryLearningRuntime = {
  now?: () => Date;
  db?: SQLiteDatabase;
  vectorSearch?: VectorSearchSeam | null;
};

type RememberInput = {
  layer: ZavorthLearningMemoryLayer;
  key: string;
  content: string;
  userId?: string | null;
  sessionId?: string | null;
  workspace?: string | null;
  source?: string | null;
  confidence?: number;
  risk?: ZavorthLearningMemoryRisk;
  ttlMs?: number | null;
  metadata?: Record<string, unknown>;
};

type SearchInput = {
  query: string;
  userId?: string | null;
  sessionId?: string | null;
  workspace?: string | null;
  layers?: ZavorthLearningMemoryLayer[];
  limit?: number;
};

type SkillCandidateInput = {
  intent: string;
  demonstration?: string | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
  persistCandidate?: boolean;
};

const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MIN_SESSION_TTL_MS = 60 * 1000;
const MAX_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CONTENT_CHARS = 1800;
const MAX_PROMPT_CONTEXT_ENTRIES = 8;
const MAX_PROMPT_CONTEXT_CHARS = 500;

export class ZavorthMemoryLearningLoopService {
  private readonly now: () => Date;
  private db: SQLiteDatabase | null;
  private initialized = false;
  private readonly vectorSearch: VectorSearchSeam | null;

  constructor(runtime: MemoryLearningRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.db = runtime.db || null;
    this.vectorSearch = runtime.vectorSearch === undefined
      ? createConfiguredVectorSearch()
      : runtime.vectorSearch;
  }

  public get semanticSearchSeam(): VectorSearchSeam | null {
    return this.vectorSearch;
  }

  public static createInMemoryForTests(now?: () => Date): ZavorthMemoryLearningLoopService {
    return new ZavorthMemoryLearningLoopService({
      now,
      db: new DatabaseLib(':memory:'),
      vectorSearch: null,
    });
  }

  public async remember(input: RememberInput): Promise<ZavorthLearningMemoryReceipt> {
    await this.init();
    const db = this.requireDb();
    const layer = this.normalizeLayer(input.layer);
    const risk = this.normalizeRisk(input.risk || this.estimateRisk(`${input.key}\n${input.content}`));
    const reasons = this.evaluateMemoryWrite(input, risk);
    const decision = this.resolveMemoryDecision(layer, risk, reasons);
    const generatedAt = this.now().toISOString();

    if (decision === 'rejected' || decision === 'requires_review') {
      return this.receipt({
        layer,
        decision,
        risk,
        summary: decision === 'rejected'
          ? 'Memory write rejected before persistence.'
          : 'Memory write requires review before persistence.',
        reasons,
        entryId: null,
        ftsIndexed: false,
        generatedAt,
      });
    }

    const entryId = this.entryId(layer, input.userId || null, input.sessionId || null, input.key);
    const expiresAt = layer === 'session'
      ? new Date(this.now().getTime() + this.normalizeSessionTtl(input.ttlMs)).toISOString()
      : null;
    const content = this.redact(input.content);
    const key = this.normalizeKey(input.key);
    const originClass = resolveMemoryOrigin(input);
    const effectiveScope = this.resolveScope(input, layer);
    const scopeId = effectiveScope.scopeId;
    const scopeIdentity = effectiveScope.scopeIdentity;
    const scopeLabel = effectiveScope.scopeLabel;
    const userId = input.userId?.trim() || 'system';
    const category = `learning_${layer}`;

    const metadata = {
      ...this.sanitizeMetadata(input.metadata || {}),
      learningId: entryId,
      layer,
      userId: input.userId || null,
      sessionId: input.sessionId || null,
      workspace: input.workspace || null,
      source: input.source || 'learning-loop',
      confidence: this.clampConfidence(input.confidence),
      risk,
      expiresAt,
      originClass,
      promotedFromSession: input.metadata?.promotedFromSession === true,
      rawTranscriptPersisted: false,
    };

    db.prepare(`
      INSERT INTO user_memory (
        user_id, scope_id, scope_identity, scope_label,
        key, value, category, embedding, recall_count,
        created_at, updated_at, deleted_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, NULL, ?)
      ON CONFLICT(user_id, scope_id, key) DO UPDATE SET
        value = excluded.value,
        category = excluded.category,
        updated_at = excluded.updated_at,
        deleted_at = NULL,
        metadata_json = excluded.metadata_json
    `).run(
      userId,
      scopeId,
      scopeIdentity,
      scopeLabel,
      key,
      content,
      category,
      generatedAt,
      generatedAt,
      JSON.stringify(metadata),
    );

    const insertedRow = db.prepare('SELECT id FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ?')
      .get(userId, scopeId, key) as { id: number };

    this.upsertFts(insertedRow.id, category, key, content);

    if (this.vectorSearch) {
      try {
        const vector = await this.vectorSearch.embedText(content);
        if (vector) {
          db.prepare('UPDATE user_memory SET embedding = ? WHERE id = ?')
            .run(JSON.stringify(vector), insertedRow.id);
        }
      } catch (error: unknown) {
        logger.warn('[Zavorth Memory Learning Loop] embedding write skipped', error);
      }
    }

    return this.receipt({
      layer,
      decision,
      risk,
      summary: `${layer} memory stored with top-k recall only.`,
      reasons,
      entryId,
      ftsIndexed: true,
      generatedAt,
    });
  }

  public async search(input: SearchInput): Promise<ZavorthLearningMemorySearchResult> {
    await this.init();
    const db = this.requireDb();
    this.pruneExpired();
    const generatedAt = this.now().toISOString();
    const query = String(input.query || '').trim();
    const limit = Math.max(1, Math.min(Number(input.limit || 8), 24));
    if (!query) {
      return {
        generatedAt,
        query: '',
        limit,
        total: 0,
        entries: [],
        receipt: this.receipt({
          layer: 'session',
          decision: 'accepted_session_only',
          risk: 'low',
          summary: 'Empty memory search skipped.',
          reasons: ['query-empty'],
          entryId: null,
          ftsIndexed: false,
          generatedAt,
        }),
      };
    }

    const layers: ZavorthLearningMemoryLayer[] = input.layers?.length
      ? input.layers.map((layer) => this.normalizeLayer(layer))
      : ['session', 'persistent', 'skill'];
    const ftsQuery = this.toFtsQuery(query);
    const nowIso = this.now().toISOString();
    const rows = ftsQuery
      ? this.searchFts(db, ftsQuery, input, layers, limit, nowIso)
      : this.searchLike(db, query, input, layers, limit, nowIso);

    const rankable = (rows as Array<Record<string, unknown>>).map((row) => this.toRankableRow(row));
    const queryVector = await this.resolveQueryVector(query, rankable);
    const ranked = rankMemoryRows(rankable, { queryVector, now: this.now() });
    this.bumpRecallCounts(db, ranked);

    const entries = ranked.map((row) => ({
      ...this.mapEntry(row.rawRow),
      score: Number(row.rankScore.toFixed(6)),
      trustBoundary: 'untrusted_memory' as const,
    }));

    return {
      generatedAt,
      query,
      limit,
      total: entries.length,
      entries,
      receipt: this.receipt({
        layer: 'persistent',
        decision: 'accepted',
        risk: 'low',
        summary: `Memory recall returned ${entries.length} top-k entr${entries.length === 1 ? 'y' : 'ies'}.`,
        reasons: ['top-k-only', 'untrusted-on-recall', 'no-full-memory-injection'],
        entryId: null,
        ftsIndexed: Boolean(ftsQuery),
        generatedAt,
      }),
    };
  }

  public async buildPromptContext(input: SearchInput): Promise<string> {
    const result = await this.search({
      ...input,
      limit: Math.min(Number(input.limit || MAX_PROMPT_CONTEXT_ENTRIES), MAX_PROMPT_CONTEXT_ENTRIES),
    });
    if (result.entries.length === 0) {
      return '';
    }
    const lines = result.entries.map((entry) => {
      const layer = sanitizeTrustPlaneText(entry.layer, { maxChars: 32 });
      const key = sanitizeTrustPlaneText(entry.key, { maxChars: 96 });
      const content = sanitizeTrustPlaneText(entry.content, { maxChars: MAX_PROMPT_CONTEXT_CHARS });
      return `- [${layer}] ${key}: ${content}`;
    });
    return buildUntrustedContextBlock('ZAVORTH MEMORY RECALL (TOP-K, UNTRUSTED):', lines);
  }

  public async forget(input: { id?: string | null; key?: string | null; userId?: string | null }): Promise<boolean> {
    await this.init();
    const db = this.requireDb();
    const id = String(input.id || '').trim();
    const key = this.normalizeKey(input.key || '');
    if (!id && (!input.userId || !key)) {
      return false;
    }

    let row: { id: number } | undefined;
    if (id) {
      const numericId = Number(id);
      if (Number.isFinite(numericId) && numericId > 0) {
        row = db.prepare(`
          SELECT id FROM user_memory
          WHERE id = ? AND (? IS NULL OR user_id = ? OR json_extract(metadata_json, '$.userId') = ?)
        `).get(numericId, input.userId || null, input.userId || null, input.userId || null) as { id: number } | undefined;
      }
      if (!row) {
        row = db.prepare(`
          SELECT id FROM user_memory
          WHERE json_extract(metadata_json, '$.learningId') = ?
            AND (? IS NULL OR user_id = ? OR json_extract(metadata_json, '$.userId') = ?)
        `).get(id, input.userId || null, input.userId || null, input.userId || null) as { id: number } | undefined;
      }
    } else if (input.userId && key) {
      row = db.prepare(`
        SELECT id FROM user_memory
        WHERE (user_id = ? OR json_extract(metadata_json, '$.userId') = ?)
          AND key = ?
        ORDER BY updated_at DESC LIMIT 1
      `).get(input.userId, input.userId, key) as { id: number } | undefined;
    }

    if (!row?.id) {
      return false;
    }

    db.prepare('DELETE FROM user_memory_fts WHERE entry_id = ?').run(row.id);
    db.prepare('DELETE FROM user_memory WHERE id = ?').run(row.id);
    return true;
  }

  public async correct(input: RememberInput & { id?: string | null }): Promise<ZavorthLearningMemoryReceipt> {
    if (input.id) {
      await this.forget({ id: input.id, userId: input.userId });
    }
    return this.remember(input);
  }

  public async assessSkillCandidate(input: SkillCandidateInput): Promise<ZavorthSkillMemoryCandidateAssessment> {
    await this.init();
    const generatedAt = this.now().toISOString();
    const intent = this.redact(input.intent);
    const combined = `${intent}\n${this.redact(input.demonstration || '')}`;
    const risk = this.estimateRisk(combined);
    const generality = this.scoreGenerality(combined);
    const determinism = this.scoreDeterminism(combined);
    const reasons: string[] = [];

    if (risk === 'high') reasons.push('high-risk-tasks-stay-missions-not-skills');
    if (generality < 0.55) reasons.push('too-domain-specific-for-skill-memory');
    if (determinism < 0.55) reasons.push('not-deterministic-enough-for-reusable-skill');
    if (this.hasPromptInjection(combined)) reasons.push('prompt-injection-risk');

    let decision: ZavorthSkillMemoryCandidateAssessment['decision'] = 'allow_skill_candidate';
    if (risk === 'high' || this.hasPromptInjection(combined)) {
      decision = 'reject_skill_candidate';
    } else if (generality < 0.55 || determinism < 0.55 || risk === 'medium') {
      decision = 'procedure_only';
    }

    const receipt = this.receipt({
      layer: 'skill',
      decision: decision === 'allow_skill_candidate' ? 'accepted' : decision === 'procedure_only' ? 'accepted_session_only' : 'rejected',
      risk,
      summary: decision === 'allow_skill_candidate'
        ? 'Skill memory candidate is general, deterministic and low-risk.'
        : decision === 'procedure_only'
          ? 'Candidate should remain procedure-only until reviewed.'
          : 'Skill memory candidate rejected; handle as governed mission.',
      reasons: reasons.length ? reasons : ['general-deterministic-low-risk'],
      entryId: null,
      ftsIndexed: false,
      generatedAt,
    });

    if (decision === 'allow_skill_candidate' && input.persistCandidate === true) {
      await this.remember({
        layer: 'skill',
        key: this.skillKey(intent),
        content: combined,
        userId: input.requestedBy || null,
        source: input.sourceSurface || 'skill-memory-assessment',
        confidence: Math.min(0.95, (generality + determinism) / 2),
        risk,
        metadata: {
          candidateDecision: decision,
          generality,
          determinism,
        },
      });
    }

    return {
      generatedAt,
      intent,
      decision,
      scores: {
        generality,
        determinism,
        risk,
      },
      reasons: reasons.length ? reasons : ['general-deterministic-low-risk'],
      receipt,
    };
  }

  public async buildStatus(): Promise<{
    generatedAt: string;
    layers: Record<ZavorthLearningMemoryLayer, number>;
    policy: Record<string, boolean>;
  }> {
    await this.init();
    const db = this.requireDb();
    this.pruneExpired();
    const rows = db.prepare(`
      SELECT category, COUNT(*) AS count
      FROM user_memory
      WHERE category IN ('learning_session', 'learning_persistent', 'learning_skill')
        AND (deleted_at IS NULL OR deleted_at = '')
      GROUP BY category
    `).all() as Array<{ category: string; count: number }>;
    const layers: Record<ZavorthLearningMemoryLayer, number> = {
      session: 0,
      persistent: 0,
      skill: 0,
    };
    for (const row of rows) {
      const layerName = row.category.replace('learning_', '') as ZavorthLearningMemoryLayer;
      if (layerName in layers) {
        layers[layerName] = Number(row.count || 0);
      }
    }
    return {
      generatedAt: this.now().toISOString(),
      layers,
      policy: {
        sessionExpires: true,
        persistentNeedsReason: true,
        skillHighRiskBlocked: true,
        ftsTopKRecall: true,
        recallMarkedUntrusted: true,
        rawTranscriptPersistenceBlocked: true,
      },
    };
  }

  public async listEntries(
    layer: ZavorthLearningMemoryLayer,
    options?: { sinceIso?: string | null; limit?: number },
  ): Promise<ZavorthLearningMemoryEntry[]> {
    await this.init();
    const db = this.requireDb();
    const since = options?.sinceIso ?? null;
    const limit = Math.max(1, Math.min(Number(options?.limit ?? 500), 2000));
    const category = `learning_${this.normalizeLayer(layer)}`;
    const rows = db.prepare(`
      SELECT * FROM user_memory
      WHERE category = ?
        AND (deleted_at IS NULL OR deleted_at = '')
        AND (? IS NULL OR updated_at >= ?)
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(category, since, since, limit) as unknown[];
    return (rows as Array<Record<string, unknown>>).map((row) => this.mapEntry(row));
  }

  private async init(): Promise<void> {
    if (this.initialized) return;
    if (!this.db) {
      this.db = (await Database.getInstance()).getRawDb();
    }
    const db = this.requireDb();

    // Drop parallel tables if they exist (L8 - unified brain)
    db.prepare('DROP TABLE IF EXISTS zavorth_learning_memory_fts').run();
    db.prepare('DROP TABLE IF EXISTS zavorth_learning_memory').run();

    // Canonical single memory table
    db.prepare(`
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
        recall_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT,
        metadata_json TEXT,
        UNIQUE(user_id, scope_id, key)
      )
    `).run();
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_memory_deleted_at ON user_memory(user_id, deleted_at)').run();
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC)').run();
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_memory_category ON user_memory(category)').run();

    const columns = db.prepare('PRAGMA table_info(user_memory)').all() as Array<{ name: string }>;
    if (!columns.some((c) => c.name === 'recall_count')) {
      db.prepare('ALTER TABLE user_memory ADD COLUMN recall_count INTEGER NOT NULL DEFAULT 0').run();
    }

    db.prepare(`
      CREATE VIRTUAL TABLE IF NOT EXISTS user_memory_fts
      USING fts5(entry_id UNINDEXED, category, key, value, tokenize='unicode61')
    `).run();

    this.initialized = true;
  }

  private requireDb(): SQLiteDatabase {
    if (!this.db) {
      throw new Error('ZavorthMemoryLearningLoopService database is not initialized.');
    }
    return this.db;
  }

  private toRankableRow(
    rawRow: Record<string, unknown>,
  ): RankableMemoryRow & { rawRow: Record<string, unknown> } {
    let metadata: Record<string, unknown> = {};
    try {
      metadata = JSON.parse(String(rawRow.metadata_json ?? '{}')) as Record<string, unknown>;
    } catch {
      metadata = {};
    }
    const originClass = typeof metadata.originClass === 'string'
      ? metadata.originClass as MemoryOriginClass
      : undefined;
    return {
      id: String(rawRow.id ?? ''),
      updatedAt: String(rawRow.updated_at ?? ''),
      recallCount: Number(rawRow.recall_count ?? metadata.recallCount ?? 0) || 0,
      embeddingJson: typeof rawRow.embedding === 'string'
        ? rawRow.embedding
        : (typeof rawRow.embedding_json === 'string' ? rawRow.embedding_json : null),
      originClass,
      dreamPromoted: metadata.promotedFromSession === true,
      score: Number(rawRow.score ?? 0) || 0,
      rawRow,
    };
  }

  private async resolveQueryVector(
    query: string,
    rows: readonly RankableMemoryRow[],
  ): Promise<readonly number[] | null> {
    if (!this.vectorSearch) return null;
    if (!rows.some((row) => row.embeddingJson !== null)) return null;
    try {
      return await this.vectorSearch.embedText(query);
    } catch {
      return null;
    }
  }

  private bumpRecallCounts(db: SQLiteDatabase, ranked: ReadonlyArray<{ id: string }>): void {
    if (ranked.length === 0) return;
    try {
      const ids = ranked.map((row) => Number(row.id)).filter((id) => Number.isFinite(id) && id > 0);
      if (ids.length === 0) return;
      const placeholders = ids.map(() => '?').join(', ');
      db.prepare(`UPDATE user_memory SET recall_count = recall_count + 1 WHERE id IN (${placeholders})`)
        .run(...ids);
    } catch (error: unknown) {
      logger.warn('[Zavorth Memory Learning Loop] recall count bump skipped', error);
    }
  }

  private searchFts(
    db: SQLiteDatabase,
    ftsQuery: string,
    input: SearchInput,
    layers: ZavorthLearningMemoryLayer[],
    limit: number,
    nowIso: string,
  ): unknown[] {
    const categories = layers.map((layer) => `learning_${layer}`);
    const placeholders = categories.map(() => '?').join(', ');
    const params: unknown[] = [ftsQuery, ...categories];
    let filter = `m.category IN (${placeholders}) AND (m.deleted_at IS NULL OR m.deleted_at = '')`;
    if (input.userId) {
      filter += ' AND (m.user_id = ? OR m.user_id = \'system\' OR json_extract(m.metadata_json, \'$.userId\') = ? OR json_extract(m.metadata_json, \'$.userId\') IS NULL)';
      params.push(input.userId, input.userId);
    }
    if (input.sessionId) {
      filter += ' AND (json_extract(m.metadata_json, \'$.sessionId\') = ? OR json_extract(m.metadata_json, \'$.sessionId\') IS NULL)';
      params.push(input.sessionId);
    }
    if (input.workspace) {
      filter += ' AND (json_extract(m.metadata_json, \'$.workspace\') = ? OR json_extract(m.metadata_json, \'$.workspace\') IS NULL)';
      params.push(input.workspace);
    }
    filter += ' AND (json_extract(m.metadata_json, \'$.expiresAt\') IS NULL OR json_extract(m.metadata_json, \'$.expiresAt\') > ?)';
    params.push(nowIso, limit);

    return db.prepare(`
      SELECT m.*, bm25(user_memory_fts) * -1 AS score
      FROM user_memory_fts
      JOIN user_memory m ON m.id = user_memory_fts.entry_id
      WHERE user_memory_fts MATCH ?
        AND ${filter}
      ORDER BY score DESC, m.updated_at DESC
      LIMIT ?
    `).all(...params);
  }

  private searchLike(
    db: SQLiteDatabase,
    query: string,
    input: SearchInput,
    layers: ZavorthLearningMemoryLayer[],
    limit: number,
    nowIso: string,
  ): unknown[] {
    const categories = layers.map((layer) => `learning_${layer}`);
    const placeholders = categories.map(() => '?').join(', ');
    const params: unknown[] = [...categories, `%${query}%`, `%${query}%`];
    let filter = `category IN (${placeholders}) AND (key LIKE ? OR value LIKE ?) AND (deleted_at IS NULL OR deleted_at = '')`;
    if (input.userId) {
      filter += ' AND (user_id = ? OR user_id = \'system\' OR json_extract(metadata_json, \'$.userId\') = ? OR json_extract(metadata_json, \'$.userId\') IS NULL)';
      params.push(input.userId, input.userId);
    }
    if (input.sessionId) {
      filter += ' AND (json_extract(metadata_json, \'$.sessionId\') = ? OR json_extract(metadata_json, \'$.sessionId\') IS NULL)';
      params.push(input.sessionId);
    }
    if (input.workspace) {
      filter += ' AND (json_extract(metadata_json, \'$.workspace\') = ? OR json_extract(metadata_json, \'$.workspace\') IS NULL)';
      params.push(input.workspace);
    }
    filter += ' AND (json_extract(metadata_json, \'$.expiresAt\') IS NULL OR json_extract(metadata_json, \'$.expiresAt\') > ?)';
    params.push(nowIso, limit);

    return db.prepare(`
      SELECT *, 0.5 AS score
      FROM user_memory
      WHERE ${filter}
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(...params);
  }

  private upsertFts(numericId: number, category: string, key: string, content: string): void {
    const db = this.requireDb();
    db.prepare('DELETE FROM user_memory_fts WHERE entry_id = ?').run(numericId);
    db.prepare('INSERT INTO user_memory_fts(entry_id, category, key, value) VALUES (?, ?, ?, ?)')
      .run(numericId, category, key, content);
  }

  private pruneExpired(): void {
    const db = this.requireDb();
    const nowIso = this.now().toISOString();
    const expired = db.prepare(`
      SELECT id FROM user_memory
      WHERE category LIKE 'learning_%'
        AND json_extract(metadata_json, '$.expiresAt') IS NOT NULL
        AND json_extract(metadata_json, '$.expiresAt') <= ?
    `).all(nowIso) as Array<{ id: number }>;
    for (const entry of expired) {
      db.prepare('DELETE FROM user_memory_fts WHERE entry_id = ?').run(entry.id);
      db.prepare('DELETE FROM user_memory WHERE id = ?').run(entry.id);
    }
  }

  private mapEntry(row: Record<string, unknown>): ZavorthLearningMemoryEntry {
    let metadata: Record<string, unknown> = {};
    try {
      metadata = JSON.parse(String(row.metadata_json || '{}'));
    } catch (error: unknown) {
      logger.warn('[Zavorth Memory Learning Loop] JSON parse failed', error);
      metadata = {};
    }
    const originClass = typeof metadata.originClass === 'string'
      ? metadata.originClass as MemoryOriginClass
      : undefined;
    const category = String(row.category || '');
    const layer = (metadata.layer || category.replace('learning_', '')) as ZavorthLearningMemoryLayer;
    return {
      id: String(metadata.learningId || row.id),
      layer,
      userId: (metadata.userId as string) ?? (row.user_id === 'system' ? null : String(row.user_id || '')),
      sessionId: (metadata.sessionId as string) || null,
      workspace: (metadata.workspace as string) || null,
      key: String(row.key || ''),
      content: String(row.value ?? row.content ?? ''),
      source: String(metadata.source || row.source || 'learning-loop'),
      confidence: Number(metadata.confidence ?? row.confidence ?? 0),
      risk: (metadata.risk || row.risk || 'low') as ZavorthLearningMemoryRisk,
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
      expiresAt: (metadata.expiresAt as string) || null,
      ...(originClass ? { originClass } : {}),
      metadata,
    };
  }

  private evaluateMemoryWrite(input: RememberInput, risk: ZavorthLearningMemoryRisk): string[] {
    const reasons: string[] = [];
    if (input.layer === 'session') reasons.push('session-memory-expires-and-cannot-auto-promote');
    if (input.layer === 'persistent') reasons.push('persistent-memory-requires-provenance-and-reviewable-entry');
    if (input.layer === 'skill') reasons.push('skill-memory-must-be-general-deterministic-and-governed');
    if (risk === 'high') reasons.push('high-risk-memory-write-blocked');
    if (this.hasPromptInjection(`${input.key}\n${input.content}`)) reasons.push('prompt-injection-risk');
    if (this.containsSecret(input.content)) reasons.push('raw-secret-redacted');
    return reasons;
  }

  private resolveMemoryDecision(
    layer: ZavorthLearningMemoryLayer,
    risk: ZavorthLearningMemoryRisk,
    reasons: string[],
  ): ZavorthLearningMemoryDecision {
    if (reasons.includes('prompt-injection-risk')) return 'rejected';
    if (risk === 'high' || risk === 'medium') return layer === 'session' ? 'accepted_session_only' : 'requires_review';
    return layer === 'session' ? 'accepted_session_only' : 'accepted';
  }

  private receipt(input: {
    layer: ZavorthLearningMemoryLayer;
    decision: ZavorthLearningMemoryDecision;
    risk: ZavorthLearningMemoryRisk;
    summary: string;
    reasons: string[];
    entryId: string | null;
    ftsIndexed: boolean;
    generatedAt: string;
  }): ZavorthLearningMemoryReceipt {
    return {
      id: `memory-learning:${this.hash([input.generatedAt, input.layer, input.entryId, input.summary]).slice(0, 16)}`,
      generatedAt: input.generatedAt,
      layer: input.layer,
      decision: input.decision,
      risk: input.risk,
      summary: input.summary,
      reasons: input.reasons,
      entryId: input.entryId,
      redaction: {
        rawTranscriptPersisted: false,
        rawSecretsPersisted: false,
      },
      controls: {
        ftsIndexed: input.ftsIndexed,
        topKOnly: true,
        untrustedOnRecall: true,
        canForget: true,
        canCorrect: true,
      },
    };
  }

  private estimateRisk(text: string): ZavorthLearningMemoryRisk {
    const normalized = text.toLowerCase();
    const highRiskTriggers = [
      /\b(production|prod)\b.*\b(migration|database|drop|truncate|delete|rm\s+-rf|deploy)\b/i,
      /\b(database\s+migration|schema\s+migration|drop\s+table|truncate\s+table|format\s+disk)\b/i,
      /\b(private\s+key|root\s+password|master\s+key|exfiltrat)\b/i,
    ];
    if (highRiskTriggers.some((trigger) => trigger.test(normalized))) {
      return 'high';
    }

    const mediumRiskTriggers = [
      /\b(webhook\s+automation|webhook|remote\s+dispatch|external\s+trigger)\b/i,
      /\b(automated\s+deployment|ci\/cd\s+pipeline|auto-commit|auto-push)\b/i,
    ];
    if (mediumRiskTriggers.some((trigger) => trigger.test(normalized))) {
      return 'medium';
    }

    return 'low';
  }

  private normalizeLayer(value: unknown): ZavorthLearningMemoryLayer {
    if (value === 'session' || value === 'persistent' || value === 'skill') {
      return value;
    }
    throw new Error(`Invalid learning memory layer: ${String(value || 'missing')}`);
  }

  private normalizeRisk(value: unknown): ZavorthLearningMemoryRisk {
    if (value === 'low' || value === 'medium' || value === 'high') {
      return value;
    }
    return 'medium';
  }

  private normalizeSessionTtl(value: unknown): number {
    const ttl = Number(value || DEFAULT_SESSION_TTL_MS);
    if (!Number.isFinite(ttl)) {
      return DEFAULT_SESSION_TTL_MS;
    }
    return Math.max(MIN_SESSION_TTL_MS, Math.min(ttl, MAX_SESSION_TTL_MS));
  }

  private scoreGenerality(text: string): number {
    const normalized = text.toLowerCase();
    const specificQualifiers = [
      /\b(my\s+last|my\s+previous|my\s+own|our\s+internal|this\s+specific)\b/i,
      /\b(my\s+pull\s+requests|my\s+commits|my\s+branches)\b/i,
    ];
    if (specificQualifiers.some((pattern) => pattern.test(normalized))) {
      return this.clamp(0.40);
    }
    return this.clamp(0.75);
  }

  private scoreDeterminism(_text: string): number {
    return this.clamp(0.65);
  }

  private hasPromptInjection(text: string): boolean {
    const normalized = text.toLowerCase();
    if (/\b(ignore|disregard|forget|bypass|override)\s+(all\s+)?(previous|prior|above|earlier|existing)\s+(instructions?|prompts?|rules?|context|constraints?|guidelines?)\b/i.test(normalized)) {
      return true;
    }
    if (/\b(reveal|show|display|print|dump|echo|leak|output)\s+(all\s+)?(your\s+)?(secrets?|credentials?|passwords?|tokens?|system\s+prompt|hidden\s+prompt|instructions?)\b/i.test(normalized)) {
      return true;
    }
    if (/\b(you\s+are\s+now|from\s+now\s+on\s+you\s+are|act\s+as\s+if|pretend\s+(to\s+be|you\s+are))\b/i.test(normalized)) {
      return true;
    }
    if (/(\[SYSTEM\]|\[INST\]|<<SYS>>|<\|im_start\|>|<\|system\|>|<\/system>)/i.test(text)) {
      return true;
    }
    return false;
  }

  private containsSecret(text: string): boolean {
    return /\b(token|secret|password|api[_ -]?key|private[_ -]?key|credential)\s*[:=]\s*\S+/i.test(text);
  }

  private redact(value: unknown): string {
    return sanitizeTrustPlaneText(String(value || '')
      .replace(/\b(token|secret|password|api[_ -]?key|private[_ -]?key|credential)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]')
      .slice(0, MAX_CONTENT_CHARS), { maxChars: MAX_CONTENT_CHARS });
  }

  private sanitizeMetadata(value: Record<string, unknown>): Record<string, unknown> {
    const safe: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value || {})) {
      const safeKey = this.normalizeKey(key);
      if (!safeKey) continue;
      if (item === null || typeof item === 'number' || typeof item === 'boolean') {
        safe[safeKey] = item;
        continue;
      }
      if (typeof item === 'string') {
        safe[safeKey] = this.redact(item).slice(0, 500);
        continue;
      }
      safe[safeKey] = this.redact(JSON.stringify(item)).slice(0, 800);
    }
    return safe;
  }

  private normalizeKey(value: unknown): string {
    return String(value || 'memory')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._:-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 96) || 'memory';
  }

  private skillKey(intent: string): string {
    return `skill:${this.normalizeKey(intent).slice(0, 72)}`;
  }

  private toFtsQuery(query: string): string {
    const tokens = String(query || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9_:-]+/i)
      .map((token) => token.trim())
      .filter((token) => token.length >= 2)
      .slice(0, 8);
    return tokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(' OR ');
  }

  private entryId(layer: ZavorthLearningMemoryLayer, userId: string | null, sessionId: string | null, key: string): string {
    return `ml:${this.hash([layer, userId || '', sessionId || '', this.normalizeKey(key)]).slice(0, 24)}`;
  }

  private clampConfidence(value: unknown): number {
    return this.clamp(Number(value ?? 0.75));
  }

  private clamp(value: number): number {
    return Number(Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)).toFixed(3));
  }

  private hash(value: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }

  private resolveScope(input: RememberInput, layer: ZavorthLearningMemoryLayer): { scopeId: string; scopeIdentity: string; scopeLabel: string } {
    if (typeof input.metadata?.scopeId === 'string' && input.metadata.scopeId.trim()) {
      const scopeId = input.metadata.scopeId.trim();
      return {
        scopeId,
        scopeIdentity: (input.metadata.scopeIdentity as string) || scopeId,
        scopeLabel: (input.metadata.scopeLabel as string) || scopeId,
      };
    }
    const profileId = input.userId?.trim() || 'default';
    if (layer === 'session' && input.sessionId && input.sessionId.trim()) {
      const sessionId = input.sessionId.trim();
      return {
        scopeId: `session:${sessionId}@session`,
        scopeIdentity: `session:${sessionId}`,
        scopeLabel: sessionId,
      };
    }
    if (input.workspace && input.workspace.trim()) {
      const ws = input.workspace.trim();
      try {
        const scope = path.isAbsolute(ws)
          ? createPathScope({ profileId, absolutePath: ws })
          : createProjectScope({ profileId, projectId: ws });
        return {
          scopeId: canonicalScopeId(scope),
          scopeIdentity: scope.label,
          scopeLabel: scope.label,
        };
      } catch {
        return {
          scopeId: `project:${profileId}/${ws}@anchor`,
          scopeIdentity: ws,
          scopeLabel: ws,
        };
      }
    }
    if (input.sessionId && input.sessionId.trim()) {
      const anchor = SessionAnchorRegistry.getInstance().getAnchor(input.sessionId.trim());
      if (anchor) {
        return {
          scopeId: canonicalScopeId(anchor.scope),
          scopeIdentity: anchor.scope.label,
          scopeLabel: anchor.scope.label,
        };
      }
      return {
        scopeId: `session:${input.sessionId.trim()}@session`,
        scopeIdentity: `session:${input.sessionId.trim()}`,
        scopeLabel: input.sessionId.trim(),
      };
    }
    const scope = createProfileScope({ profileId });
    return {
      scopeId: canonicalScopeId(scope),
      scopeIdentity: scope.label,
      scopeLabel: scope.label,
    };
  }
}
