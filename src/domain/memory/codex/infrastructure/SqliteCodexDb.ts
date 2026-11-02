/**
 * SQLite Database Substrate for MNEMOS Codex
 *
 * Implements relational storage, WAL mode, transactional consistency,
 * and FTS5 full-text indexing for knowledge retrieval.
 */

import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type {
  CodexAuditLogEntry,
  CodexScopeMode,
  CodexWorkspace,
  DocumentChunk,
  LexicalSearchResult,
  SourceDocument,
  SourceDocumentStatus,
} from '../../../../contracts/codex/CodexDomainContracts.js';
import type { StudioArtifact, StudioArtifactType } from '../../../../contracts/codex/CodexStudioContracts.js';

export interface ISqliteCodexDb {
  close(): void;
  // Workspaces
  createWorkspace(workspace: Omit<CodexWorkspace, 'createdAt' | 'updatedAt' | 'sourceIds'>): CodexWorkspace;
  getWorkspace(id: string): CodexWorkspace | null;
  listWorkspaces(): readonly CodexWorkspace[];
  updateWorkspaceScope(id: string, scopeMode: CodexScopeMode): boolean;
  deleteWorkspace(id: string): boolean;
  // Sources
  createSource(source: Omit<SourceDocument, 'createdAt' | 'updatedAt'>): SourceDocument;
  getSource(id: string): SourceDocument | null;
  listSources(codexId: string, activeOnly?: boolean): readonly SourceDocument[];
  updateSourceStatus(id: string, status: SourceDocumentStatus, chunkCount?: number, wordCount?: number, errorMessage?: string | null): boolean;
  toggleSourceActive(id: string, active: boolean): boolean;
  deleteSource(id: string): boolean;
  // Chunks & Search
  insertChunks(chunks: readonly DocumentChunk[]): void;
  getChunksForSource(sourceId: string): readonly DocumentChunk[];
  searchLexical(codexId: string, query: string, limit?: number, activeSourcesOnly?: boolean): readonly LexicalSearchResult[];
  // Artifacts
  createArtifact(artifact: Omit<StudioArtifact, 'createdAt'>): StudioArtifact;
  getArtifact(id: string): StudioArtifact | null;
  listArtifacts(codexId: string, type?: StudioArtifactType): readonly StudioArtifact[];
  // Audit
  recordAuditEvent(entry: Omit<CodexAuditLogEntry, 'id' | 'timestamp'>): void;
}

export class SqliteCodexDb implements ISqliteCodexDb {
  private readonly db: BetterSqlite3.Database;
  private readonly isMemory: boolean;

  public constructor(dbPath: string = ':memory:') {
    this.isMemory = dbPath === ':memory:';

    if (!this.isMemory) {
      const resolved = path.resolve(dbPath);
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      this.db = new BetterSqlite3(resolved);
    } else {
      this.db = new BetterSqlite3(':memory:');
    }

    this.configurePragmas();
    this.initializeSchema();
  }

  private configurePragmas(): void {
    if (!this.isMemory) {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
    }
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS codex_workspaces (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        scope_mode TEXT NOT NULL DEFAULT 'strict_sources',
        tags_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codex_sources (
        id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL REFERENCES codex_workspaces(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        cas_storage_path TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        chunk_count INTEGER NOT NULL DEFAULT 0,
        word_count INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        error_message TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codex_chunks (
        id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL REFERENCES codex_workspaces(id) ON DELETE CASCADE,
        source_id TEXT NOT NULL REFERENCES codex_sources(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        parent_section_title TEXT NOT NULL DEFAULT '',
        heading_breadcrumbs_json TEXT NOT NULL DEFAULT '[]',
        content TEXT NOT NULL,
        token_count INTEGER NOT NULL DEFAULT 0,
        start_line INTEGER NOT NULL DEFAULT 0,
        end_line INTEGER NOT NULL DEFAULT 0,
        start_timestamp_ms INTEGER,
        end_timestamp_ms INTEGER,
        sha256 TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS codex_chunks_fts USING fts5(
        chunk_id UNINDEXED,
        codex_id UNINDEXED,
        source_id UNINDEXED,
        content,
        parent_section_title,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TABLE IF NOT EXISTS codex_artifacts (
        id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL REFERENCES codex_workspaces(id) ON DELETE CASCADE,
        artifact_type TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        format TEXT NOT NULL,
        source_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codex_audit_log (
        id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        actor TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_codex_sources_codex_id ON codex_sources(codex_id);
      CREATE INDEX IF NOT EXISTS idx_codex_chunks_source_id ON codex_chunks(source_id);
      CREATE INDEX IF NOT EXISTS idx_codex_chunks_codex_id ON codex_chunks(codex_id);
      CREATE INDEX IF NOT EXISTS idx_codex_artifacts_codex_id ON codex_artifacts(codex_id);
    `);
  }

  public close(): void {
    this.db.close();
  }

  public createWorkspace(workspace: Omit<CodexWorkspace, 'createdAt' | 'updatedAt' | 'sourceIds'>): CodexWorkspace {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO codex_workspaces (id, title, description, scope_mode, tags_json, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      workspace.id,
      workspace.title,
      workspace.description || '',
      workspace.scopeMode,
      JSON.stringify(workspace.tags || []),
      JSON.stringify(workspace.metadata || {}),
      now,
      now
    );

    return {
      ...workspace,
      tags: workspace.tags || [],
      sourceIds: [],
      createdAt: now,
      updatedAt: now,
      metadata: workspace.metadata || {},
    };
  }

  public getWorkspace(id: string): CodexWorkspace | null {
    const row = this.db.prepare(`
      SELECT id, title, description, scope_mode, tags_json, metadata_json, created_at, updated_at
      FROM codex_workspaces
      WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return null;
    }

    const sources = this.db.prepare(`
      SELECT id FROM codex_sources WHERE codex_id = ?
    `).all(id) as { id: string }[];

    return {
      id: String(row.id),
      title: String(row.title),
      description: String(row.description),
      scopeMode: row.scope_mode as CodexScopeMode,
      tags: JSON.parse(String(row.tags_json || '[]')),
      sourceIds: sources.map((s) => s.id),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      metadata: JSON.parse(String(row.metadata_json || '{}')),
    };
  }

  public listWorkspaces(): readonly CodexWorkspace[] {
    const rows = this.db.prepare(`
      SELECT id, title, description, scope_mode, tags_json, metadata_json, created_at, updated_at
      FROM codex_workspaces
      ORDER BY updated_at DESC
    `).all() as Record<string, unknown>[];

    return rows.map((row) => {
      const sources = this.db.prepare(`
        SELECT id FROM codex_sources WHERE codex_id = ?
      `).all(row.id) as { id: string }[];

      return {
        id: String(row.id),
        title: String(row.title),
        description: String(row.description),
        scopeMode: row.scope_mode as CodexScopeMode,
        tags: JSON.parse(String(row.tags_json || '[]')),
        sourceIds: sources.map((s) => s.id),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        metadata: JSON.parse(String(row.metadata_json || '{}')),
      };
    });
  }

  public updateWorkspaceScope(id: string, scopeMode: CodexScopeMode): boolean {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE codex_workspaces
      SET scope_mode = ?, updated_at = ?
      WHERE id = ?
    `).run(scopeMode, now, id);

    return (result.changes ?? 0) > 0;
  }

  public deleteWorkspace(id: string): boolean {
    const result = this.db.prepare(`
      DELETE FROM codex_workspaces WHERE id = ?
    `).run(id);

    return (result.changes ?? 0) > 0;
  }

  public createSource(source: Omit<SourceDocument, 'createdAt' | 'updatedAt'>): SourceDocument {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO codex_sources (
        id, codex_id, title, original_filename, mime_type, byte_size,
        sha256, cas_storage_path, status, chunk_count, word_count,
        active, error_message, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      source.id,
      source.codexId,
      source.title,
      source.originalFilename,
      source.mimeType,
      source.byteSize,
      source.sha256,
      source.casStoragePath,
      source.status,
      source.chunkCount || 0,
      source.wordCount || 0,
      source.active ? 1 : 0,
      source.errorMessage || null,
      JSON.stringify(source.metadata || {}),
      now,
      now
    );

    return {
      ...source,
      createdAt: now,
      updatedAt: now,
    };
  }

  public getSource(id: string): SourceDocument | null {
    const row = this.db.prepare(`
      SELECT * FROM codex_sources WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return null;
    }

    return this.mapSourceRow(row);
  }

  public listSources(codexId: string, activeOnly: boolean = false): readonly SourceDocument[] {
    const sql = activeOnly
      ? `SELECT * FROM codex_sources WHERE codex_id = ? AND active = 1 ORDER BY created_at ASC`
      : `SELECT * FROM codex_sources WHERE codex_id = ? ORDER BY created_at ASC`;

    const rows = this.db.prepare(sql).all(codexId) as Record<string, unknown>[];
    return rows.map((r) => this.mapSourceRow(r));
  }

  public updateSourceStatus(
    id: string,
    status: SourceDocumentStatus,
    chunkCount?: number,
    wordCount?: number,
    errorMessage?: string | null
  ): boolean {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE codex_sources
      SET status = ?,
          chunk_count = COALESCE(?, chunk_count),
          word_count = COALESCE(?, word_count),
          error_message = ?,
          updated_at = ?
      WHERE id = ?
    `).run(status, chunkCount ?? null, wordCount ?? null, errorMessage ?? null, now, id);

    return (result.changes ?? 0) > 0;
  }

  public toggleSourceActive(id: string, active: boolean): boolean {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE codex_sources
      SET active = ?, updated_at = ?
      WHERE id = ?
    `).run(active ? 1 : 0, now, id);

    return (result.changes ?? 0) > 0;
  }

  public deleteSource(id: string): boolean {
    const result = this.db.prepare(`
      DELETE FROM codex_sources WHERE id = ?
    `).run(id);

    return (result.changes ?? 0) > 0;
  }

  public insertChunks(chunks: readonly DocumentChunk[]): void {
    if (chunks.length === 0) return;

    const insertChunkStmt = this.db.prepare(`
      INSERT INTO codex_chunks (
        id, codex_id, source_id, chunk_index, parent_section_title,
        heading_breadcrumbs_json, content, token_count, start_line,
        end_line, start_timestamp_ms, end_timestamp_ms, sha256, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFtsStmt = this.db.prepare(`
      INSERT INTO codex_chunks_fts (chunk_id, codex_id, source_id, content, parent_section_title)
      VALUES (?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((items: readonly DocumentChunk[]) => {
      for (const item of items) {
        insertChunkStmt.run(
          item.id,
          item.codexId,
          item.sourceId,
          item.chunkIndex,
          item.parentSectionTitle || '',
          JSON.stringify(item.headingBreadcrumbs || []),
          item.content,
          item.tokenCount || 0,
          item.startLine,
          item.endLine,
          item.startTimestampMs ?? null,
          item.endTimestampMs ?? null,
          item.sha256,
          item.createdAt
        );

        insertFtsStmt.run(
          item.id,
          item.codexId,
          item.sourceId,
          item.content,
          item.parentSectionTitle || ''
        );
      }
    });

    insertMany(chunks);
  }

  public getChunksForSource(sourceId: string): readonly DocumentChunk[] {
    const rows = this.db.prepare(`
      SELECT * FROM codex_chunks WHERE source_id = ? ORDER BY chunk_index ASC
    `).all(sourceId) as Record<string, unknown>[];

    return rows.map((r) => this.mapChunkRow(r));
  }

  public searchLexical(
    codexId: string,
    query: string,
    limit: number = 10,
    activeSourcesOnly: boolean = true
  ): readonly LexicalSearchResult[] {
    const sanitized = query.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    if (!sanitized) {
      return [];
    }

    const ftsQuery = sanitized
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .map((term) => `"${term}"*`)
      .join(' OR ');

    if (!ftsQuery) {
      return [];
    }

    const sql = activeSourcesOnly
      ? `
        SELECT fts.chunk_id, fts.rank, c.*, s.title as source_title, s.original_filename, s.mime_type, s.byte_size, s.sha256 as source_sha256, s.cas_storage_path, s.status as source_status, s.chunk_count, s.word_count, s.active as source_active, s.created_at as source_created_at, s.updated_at as source_updated_at, s.metadata_json as source_metadata
        FROM codex_chunks_fts fts
        JOIN codex_chunks c ON c.id = fts.chunk_id
        JOIN codex_sources s ON s.id = c.source_id
        WHERE fts.codex_id = ? AND s.active = 1 AND codex_chunks_fts MATCH ?
        ORDER BY fts.rank
        LIMIT ?
      `
      : `
        SELECT fts.chunk_id, fts.rank, c.*, s.title as source_title, s.original_filename, s.mime_type, s.byte_size, s.sha256 as source_sha256, s.cas_storage_path, s.status as source_status, s.chunk_count, s.word_count, s.active as source_active, s.created_at as source_created_at, s.updated_at as source_updated_at, s.metadata_json as source_metadata
        FROM codex_chunks_fts fts
        JOIN codex_chunks c ON c.id = fts.chunk_id
        JOIN codex_sources s ON s.id = c.source_id
        WHERE fts.codex_id = ? AND codex_chunks_fts MATCH ?
        ORDER BY fts.rank
        LIMIT ?
      `;

    try {
      const rows = this.db.prepare(sql).all(codexId, ftsQuery, limit) as Record<string, unknown>[];
      return rows.map((r) => {
        const chunk = this.mapChunkRow(r);
        const source: SourceDocument = {
          id: String(r.source_id),
          codexId: String(r.codex_id),
          title: String(r.source_title),
          originalFilename: String(r.original_filename),
          mimeType: String(r.mime_type),
          byteSize: Number(r.byte_size),
          sha256: String(r.source_sha256),
          casStoragePath: String(r.cas_storage_path),
          status: r.source_status as SourceDocumentStatus,
          chunkCount: Number(r.chunk_count),
          wordCount: Number(r.word_count),
          active: Number(r.source_active) === 1,
          createdAt: String(r.source_created_at),
          updatedAt: String(r.source_updated_at),
          metadata: JSON.parse(String(r.source_metadata || '{}')),
        };

        return {
          chunk,
          source,
          score: Math.abs(Number(r.rank || 0)),
          matchedTerms: sanitized.split(/\s+/),
        };
      });
    } catch {
      return [];
    }
  }

  public createArtifact(artifact: Omit<StudioArtifact, 'createdAt'>): StudioArtifact {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO codex_artifacts (
        id, codex_id, artifact_type, title, content, format,
        source_evidence_ids_json, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      artifact.id,
      artifact.codexId,
      artifact.artifactType,
      artifact.title,
      artifact.content,
      artifact.format,
      JSON.stringify(artifact.sourceEvidenceIds || []),
      JSON.stringify(artifact.metadata || {}),
      now
    );

    return {
      ...artifact,
      createdAt: now,
    };
  }

  public getArtifact(id: string): StudioArtifact | null {
    const row = this.db.prepare(`
      SELECT * FROM codex_artifacts WHERE id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      codexId: String(row.codex_id),
      artifactType: row.artifact_type as StudioArtifactType,
      title: String(row.title),
      content: String(row.content),
      format: row.format as StudioArtifact['format'],
      sourceEvidenceIds: JSON.parse(String(row.source_evidence_ids_json || '[]')),
      metadata: JSON.parse(String(row.metadata_json || '{}')),
      createdAt: String(row.created_at),
    };
  }

  public listArtifacts(codexId: string, type?: StudioArtifactType): readonly StudioArtifact[] {
    const sql = type
      ? `SELECT * FROM codex_artifacts WHERE codex_id = ? AND artifact_type = ? ORDER BY created_at DESC`
      : `SELECT * FROM codex_artifacts WHERE codex_id = ? ORDER BY created_at DESC`;

    const rows = (type ? this.db.prepare(sql).all(codexId, type) : this.db.prepare(sql).all(codexId)) as Record<string, unknown>[];

    return rows.map((row) => ({
      id: String(row.id),
      codexId: String(row.codex_id),
      artifactType: row.artifact_type as StudioArtifactType,
      title: String(row.title),
      content: String(row.content),
      format: row.format as StudioArtifact['format'],
      sourceEvidenceIds: JSON.parse(String(row.source_evidence_ids_json || '[]')),
      metadata: JSON.parse(String(row.metadata_json || '{}')),
      createdAt: String(row.created_at),
    }));
  }

  public recordAuditEvent(entry: Omit<CodexAuditLogEntry, 'id' | 'timestamp'>): void {
    const now = new Date().toISOString();
    const id = `audit_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    this.db.prepare(`
      INSERT INTO codex_audit_log (id, codex_id, event_type, actor, details_json, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      entry.codexId,
      entry.eventType,
      entry.actor,
      JSON.stringify(entry.details || {}),
      now
    );
  }

  private mapSourceRow(row: Record<string, unknown>): SourceDocument {
    return {
      id: String(row.id),
      codexId: String(row.codex_id),
      title: String(row.title),
      originalFilename: String(row.original_filename),
      mimeType: String(row.mime_type),
      byteSize: Number(row.byte_size),
      sha256: String(row.sha256),
      casStoragePath: String(row.cas_storage_path),
      status: row.status as SourceDocumentStatus,
      chunkCount: Number(row.chunk_count),
      wordCount: Number(row.word_count),
      active: Number(row.active) === 1,
      errorMessage: row.error_message ? String(row.error_message) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      metadata: JSON.parse(String(row.metadata_json || '{}')),
    };
  }

  private mapChunkRow(row: Record<string, unknown>): DocumentChunk {
    return {
      id: String(row.id),
      codexId: String(row.codex_id),
      sourceId: String(row.source_id),
      chunkIndex: Number(row.chunk_index),
      parentSectionTitle: String(row.parent_section_title || ''),
      headingBreadcrumbs: JSON.parse(String(row.heading_breadcrumbs_json || '[]')),
      content: String(row.content),
      tokenCount: Number(row.token_count),
      startLine: Number(row.start_line),
      endLine: Number(row.end_line),
      startTimestampMs: row.start_timestamp_ms !== null && row.start_timestamp_ms !== undefined ? Number(row.start_timestamp_ms) : null,
      endTimestampMs: row.end_timestamp_ms !== null && row.end_timestamp_ms !== undefined ? Number(row.end_timestamp_ms) : null,
      sha256: String(row.sha256),
      createdAt: String(row.created_at),
    };
  }
}
