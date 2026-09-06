import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  MemoryKnowledgeBackendId,
  MemoryKnowledgeQueryReceipt,
  MemoryKnowledgeQueryResult,
  MemoryKnowledgeRecord,
  MemoryKnowledgeWriteReceipt,
} from '../../contracts/core/SourceMemoryDocumentTerminalPackContract.js';
import BetterSqlite3 from 'better-sqlite3';
import {
  decryptAtRestIfNeeded,
  encryptAtRest,
  extractKeywords,
  hashId,
  normalizeId,
  normalizeNamespace,
  resolveAtRestEncryptionKey,
  sanitizeMetadata,
} from './SqliteVecMemoryBackend.js';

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

type FtsRow = {
  id: string;
  namespace: string;
  token_vault: string;
  text_enc: string;
  metadata_json_enc: string;
  keywords_json_enc: string;
  created_at: string;
};

type Runtime = {
  dbPath?: string;
  now?: () => Date;
  forceJsonFallback?: boolean;
  atRestEncryptionKey?: string | Buffer;
  atRestEncryptionKeyPath?: string;
};

const FTS_RECORDS_TABLE = 'zavorth_fts_records';
const FTS_INDEX_TABLE = 'zavorth_fts_index';
const MAX_FTS_QUERY_CHARS = 2048;
const FTS_QUERY_TOKEN_LIMIT = 24;

/**
 * SqliteFtsMemoryBackend — lexical memory over SQLite WAL + FTS5.
 *
 * Hermes-strategy port (hermes_state FTS5 session store): every write lands
 * in WAL mode and is indexed for sub-millisecond full-text recall. Zavorth
 * hardening on top: the FTS vault stores only HMAC blind-index tokens keyed
 * by the at-rest key (no plaintext terms at rest), while text and metadata
 * keep the AES-256-GCM field encryption shared with SqliteVecMemoryBackend.
 * Exact-token search; prefix/phrase queries are out of scope by design.
 */
export class SqliteFtsMemoryBackend {
  public readonly backendId: MemoryKnowledgeBackendId = 'sqlite-fts-memory-backend';
  private readonly now: () => Date;
  private readonly dbPath: string;
  private readonly jsonFallbackPath: string;
  private readonly atRestEncryptionKey: Buffer;
  private readonly db: SqliteDatabase | null;
  private readonly ftsAvailable: boolean;

  constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.dbPath = runtime.dbPath === ':memory:'
      ? ':memory:'
      : path.resolve(runtime.dbPath || path.join(process.cwd(), 'data', 'source-credential-vault', 'memory-fts.sqlite'));
    this.jsonFallbackPath = this.dbPath === ':memory:'
      ? path.join(os.tmpdir(), 'zavorth-source-credential-vault-memory-fts-fallback.json')
      : this.dbPath.replace(/\.sqlite$/i, '.json');
    this.atRestEncryptionKey = resolveAtRestEncryptionKey({
      dbPath: this.dbPath,
      keyPath: runtime.atRestEncryptionKeyPath,
      key: runtime.atRestEncryptionKey,
    });
    this.db = runtime.forceJsonFallback ? null : this.openSqlite(this.dbPath);
    this.ftsAvailable = this.db ? probeFts5(this.db) : false;
    if (this.db) {
      this.migrate();
    } else {
      this.ensureJsonFallback();
    }
  }

  public write(input: {
    namespace?: string;
    text: string;
    metadata?: Record<string, unknown>;
    id?: string;
  }): { record: MemoryKnowledgeRecord; receipt: MemoryKnowledgeWriteReceipt } {
    const namespace = normalizeNamespace(input.namespace);
    const text = String(input.text || '').trim();
    const id = normalizeId(input.id || hashId(`${namespace}:${text}:${this.now().toISOString()}`));
    const record: MemoryKnowledgeRecord = {
      id,
      namespace,
      text,
      metadata: sanitizeMetadata(input.metadata || {}),
      keywords: extractKeywords(text),
      vector: [],
      vectorHash: hashId(`fts:${namespace}:${id}`),
      createdAt: this.now().toISOString(),
    };
    if (!text) {
      return { record, receipt: this.writeReceipt('blocked', null, namespace, 'Memory text is empty.') };
    }
    this.persistRecord(record);
    return {
      record,
      receipt: this.writeReceipt('applied', record.id, namespace, 'Memory record indexed in FTS5 blind-index vault.'),
    };
  }

  public query(input: {
    namespace?: string;
    query: string;
    limit?: number;
  }): { results: MemoryKnowledgeQueryResult[]; receipt: MemoryKnowledgeQueryReceipt } {
    const namespace = input.namespace && input.namespace.trim() !== '' && input.namespace !== '*'
      ? normalizeNamespace(input.namespace)
      : null;
    const query = String(input.query || '').trim().slice(0, MAX_FTS_QUERY_CHARS);
    if (!query) {
      return { results: [], receipt: this.queryReceipt('blocked', namespace || 'all', query, [], 0, 'Memory query is empty.') };
    }
    const tokens = tokenizeForVault(query).slice(0, FTS_QUERY_TOKEN_LIMIT);
    if (tokens.length === 0) {
      return { results: [], receipt: this.queryReceipt('applied', namespace || 'all', query, [], 0, 'Query has no searchable tokens.') };
    }
    const limit = Math.max(1, input.limit || 5);
    const rows = this.searchRows(namespace, tokens, limit);
    const results: MemoryKnowledgeQueryResult[] = rows.map((row, index) => ({
      recordId: row.id,
      namespace: row.namespace,
      text: this.decryptText(row.text_enc),
      score: Number((1 - index / Math.max(1, rows.length)).toFixed(6)),
      keywords: this.decryptKeywords(row.keywords_json_enc),
      metadata: this.decryptMetadata(row.metadata_json_enc),
      createdAt: row.created_at,
    }));
    return {
      results,
      receipt: this.queryReceipt(
        'applied',
        namespace || 'all',
        query,
        results.map((result) => result.recordId),
        results[0]?.score || 0,
        this.ftsAvailable ? 'Lexical recall against FTS5 blind-index vault.' : 'Lexical recall against LIKE fallback (FTS5 unavailable).',
      ),
    };
  }

  public countRecords(namespace?: string): number {
    if (!this.db) return this.readJsonRecords(namespace).length;
    try {
      if (namespace) {
        const row = this.db.prepare(`SELECT COUNT(*) AS total FROM ${FTS_RECORDS_TABLE} WHERE namespace = ?`).get(normalizeNamespace(namespace)) as { total?: number } | undefined;
        return Number(row?.total || 0);
      }
      const row = this.db.prepare(`SELECT COUNT(*) AS total FROM ${FTS_RECORDS_TABLE}`).get() as { total?: number } | undefined;
      return Number(row?.total || 0);
    } catch {
      return 0;
    }
  }

  public close(): void {
    try {
      this.db?.close();
    } catch {
      return;
    }
  }

  private tokenVault(text: string, keywords: string[]): string {
    const tokens = tokenizeForVault(`${text} ${keywords.join(' ')}`);
    return tokens.map((token) => blindIndexToken(token, this.atRestEncryptionKey)).join(' ');
  }

  private persistRecord(record: MemoryKnowledgeRecord): void {
    if (!this.db) {
      const records = this.readJsonRecords().filter((entry) => entry.id !== record.id);
      records.push(record);
      this.writeJsonRecords(records);
      return;
    }
    const vault = this.tokenVault(record.text, record.keywords);
    this.db.prepare(`
      INSERT OR REPLACE INTO ${FTS_RECORDS_TABLE}
        (id, namespace, token_vault, text_enc, metadata_json_enc, keywords_json_enc, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.namespace,
      vault,
      encryptAtRest(record.text, this.atRestEncryptionKey),
      encryptAtRest(JSON.stringify(record.metadata), this.atRestEncryptionKey),
      encryptAtRest(JSON.stringify(record.keywords), this.atRestEncryptionKey),
      record.createdAt,
    );
  }

  private searchRows(namespace: string | null, tokens: string[], limit: number): FtsRow[] {
    const vaultTokens = tokens.map((token) => blindIndexToken(token, this.atRestEncryptionKey));
    if (!this.db) {
      const wanted = new Set(vaultTokens);
      return this.readJsonRecords(namespace || undefined)
        .map((record) => ({ record, hits: this.tokenVault(record.text, record.keywords).split(' ').filter((token) => wanted.has(token)).length }))
        .filter((entry) => entry.hits > 0)
        .sort((left, right) => right.hits - left.hits || right.record.createdAt.localeCompare(left.record.createdAt))
        .slice(0, limit)
        .map((entry) => this.recordToRow(entry.record));
    }
    try {
      if (this.ftsAvailable) {
        const match = vaultTokens.map((token) => `"${token}"`).join(' OR ');
        if (namespace) {
          const rows = this.db.prepare(`
            SELECT r.id AS id, r.namespace AS namespace, r.token_vault AS token_vault,
                   r.text_enc AS text_enc, r.metadata_json_enc AS metadata_json_enc,
                   r.keywords_json_enc AS keywords_json_enc, r.created_at AS created_at
            FROM ${FTS_INDEX_TABLE} AS f
            JOIN ${FTS_RECORDS_TABLE} AS r ON r.id = f.id
            WHERE f.token_vault MATCH ? AND r.namespace = ?
            ORDER BY rank
            LIMIT ?
          `).all(match, namespace, limit) as FtsRow[];
          if (rows.length > 0) return rows;
        } else {
          const rows = this.db.prepare(`
            SELECT r.id AS id, r.namespace AS namespace, r.token_vault AS token_vault,
                   r.text_enc AS text_enc, r.metadata_json_enc AS metadata_json_enc,
                   r.keywords_json_enc AS keywords_json_enc, r.created_at AS created_at
            FROM ${FTS_INDEX_TABLE} AS f
            JOIN ${FTS_RECORDS_TABLE} AS r ON r.id = f.id
            WHERE f.token_vault MATCH ?
            ORDER BY rank
            LIMIT ?
          `).all(match, limit) as FtsRow[];
          if (rows.length > 0) return rows;
        }
      }
      const likeClauses = vaultTokens.map(() => `token_vault LIKE ?`).join(' OR ');
      const params = vaultTokens.map((token) => `%${token}%`);
      if (namespace) {
        return this.db.prepare(`
          SELECT id, namespace, token_vault, text_enc, metadata_json_enc, keywords_json_enc, created_at
          FROM ${FTS_RECORDS_TABLE}
          WHERE namespace = ? AND (${likeClauses})
          ORDER BY created_at DESC
          LIMIT ?
        `).all(namespace, ...params, limit) as FtsRow[];
      }
      return this.db.prepare(`
        SELECT id, namespace, token_vault, text_enc, metadata_json_enc, keywords_json_enc, created_at
        FROM ${FTS_RECORDS_TABLE}
        WHERE (${likeClauses})
        ORDER BY created_at DESC
        LIMIT ?
      `).all(...params, limit) as FtsRow[];
    } catch {
      return [];
    }
  }

  private recordToRow(record: MemoryKnowledgeRecord): FtsRow {
    return {
      id: record.id,
      namespace: record.namespace,
      token_vault: this.tokenVault(record.text, record.keywords),
      text_enc: encryptAtRest(record.text, this.atRestEncryptionKey),
      metadata_json_enc: encryptAtRest(JSON.stringify(record.metadata), this.atRestEncryptionKey),
      keywords_json_enc: encryptAtRest(JSON.stringify(record.keywords), this.atRestEncryptionKey),
      created_at: record.createdAt,
    };
  }

  private decryptText(value: string): string {
    try {
      return decryptAtRestIfNeeded(value, this.atRestEncryptionKey);
    } catch {
      return '';
    }
  }

  private decryptMetadata(value: string): Record<string, unknown> {
    try {
      const parsed = JSON.parse(decryptAtRestIfNeeded(value, this.atRestEncryptionKey)) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }

  private decryptKeywords(value: string): string[] {
    try {
      const parsed = JSON.parse(decryptAtRestIfNeeded(value, this.atRestEncryptionKey)) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  private openSqlite(dbPath: string): SqliteDatabase | null {
    try {
      if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const db = new (BetterSqlite3 as unknown as SqliteConstructor)(dbPath);
      db.exec('PRAGMA journal_mode = WAL;');
      return db;
    } catch {
      try {
        this.ensureJsonFallback();
      } catch {
        return null;
      }
      return null;
    }
  }

  private migrate(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ${FTS_RECORDS_TABLE} (
        id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        token_vault TEXT NOT NULL,
        text_enc TEXT NOT NULL,
        metadata_json_enc TEXT NOT NULL,
        keywords_json_enc TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_zavorth_fts_namespace ON ${FTS_RECORDS_TABLE}(namespace);
      CREATE INDEX IF NOT EXISTS idx_zavorth_fts_created ON ${FTS_RECORDS_TABLE}(created_at);
    `);
    if (this.ftsAvailable) {
      this.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS ${FTS_INDEX_TABLE} USING fts5(
          id UNINDEXED,
          token_vault,
          content='${FTS_RECORDS_TABLE}',
          content_rowid='rowid'
        );
        CREATE TRIGGER IF NOT EXISTS trg_zavorth_fts_insert AFTER INSERT ON ${FTS_RECORDS_TABLE} BEGIN
          INSERT INTO ${FTS_INDEX_TABLE}(rowid, id, token_vault)
          VALUES (new.rowid, new.id, new.token_vault);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_zavorth_fts_delete AFTER DELETE ON ${FTS_RECORDS_TABLE} BEGIN
          INSERT INTO ${FTS_INDEX_TABLE}(${FTS_INDEX_TABLE}, rowid, id, token_vault)
          VALUES ('delete', old.rowid, old.id, old.token_vault);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_zavorth_fts_update AFTER UPDATE ON ${FTS_RECORDS_TABLE} BEGIN
          INSERT INTO ${FTS_INDEX_TABLE}(${FTS_INDEX_TABLE}, rowid, id, token_vault)
          VALUES ('delete', old.rowid, old.id, old.token_vault);
          INSERT INTO ${FTS_INDEX_TABLE}(rowid, id, token_vault)
          VALUES (new.rowid, new.id, new.token_vault);
        END;
      `);
      this.backfillIndex();
    }
  }

  private backfillIndex(): void {
    if (!this.db || !this.ftsAvailable) return;
    try {
      const count = this.db.prepare(`SELECT COUNT(*) AS total FROM ${FTS_INDEX_TABLE}`).get() as { total?: number } | undefined;
      if (Number(count?.total || 0) > 0) return;
      this.db.exec(`INSERT INTO ${FTS_INDEX_TABLE}(rowid, id, token_vault) SELECT rowid, id, token_vault FROM ${FTS_RECORDS_TABLE};`);
    } catch {
      return;
    }
  }

  private ensureJsonFallback(): void {
    try {
      fs.mkdirSync(path.dirname(this.jsonFallbackPath), { recursive: true });
      if (!fs.existsSync(this.jsonFallbackPath)) {
        fs.writeFileSync(this.jsonFallbackPath, encryptAtRest('[]', this.atRestEncryptionKey), 'utf8');
      }
    } catch {
      return;
    }
  }

  private readJsonRecords(namespace?: string): MemoryKnowledgeRecord[] {
    try {
      const raw = fs.readFileSync(this.jsonFallbackPath, 'utf8').trim();
      const parsed = JSON.parse(decryptAtRestIfNeeded(raw || '[]', this.atRestEncryptionKey)) as MemoryKnowledgeRecord[];
      const records = Array.isArray(parsed) ? parsed : [];
      return namespace ? records.filter((record) => record.namespace === normalizeNamespace(namespace)) : records;
    } catch {
      return [];
    }
  }

  private writeJsonRecords(records: MemoryKnowledgeRecord[]): void {
    this.ensureJsonFallback();
    fs.writeFileSync(this.jsonFallbackPath, encryptAtRest(JSON.stringify(records, null, 2), this.atRestEncryptionKey), 'utf8');
  }

  private writeReceipt(
    status: MemoryKnowledgeWriteReceipt['status'],
    recordId: string | null,
    namespace: string,
    reason: string,
  ): MemoryKnowledgeWriteReceipt {
    return {
      id: `credential-vault.memory.write.${hashId(`${namespace}:${recordId || reason}`)}`,
      status,
      backendId: this.backendId,
      recordId,
      namespace,
      vectorDimensions: 0,
      sqliteVecExtensionLoaded: false,
      atRestEncrypted: true,
      atRestEncryptionMode: 'field',
      fullFileEncrypted: false,
      fullFileEncryptionStatus: 'off',
      artifactFirst: true,
      replayable: true,
      liveIoPerformed: false,
      secretValuesSerialized: false,
      reason,
    };
  }

  private queryReceipt(
    status: MemoryKnowledgeQueryReceipt['status'],
    namespace: string,
    query: string,
    resultRecordIds: string[],
    topScore: number,
    reason: string,
  ): MemoryKnowledgeQueryReceipt {
    return {
      id: `credential-vault.memory.query.${hashId(`${namespace}:${query}`)}`,
      status,
      backendId: this.backendId,
      namespace,
      query,
      resultRecordIds,
      topScore,
      atRestEncrypted: true,
      atRestEncryptionMode: 'field',
      fullFileEncrypted: false,
      fullFileEncryptionStatus: 'off',
      artifactFirst: true,
      replayable: true,
      liveIoPerformed: false,
      secretValuesSerialized: false,
      reason,
    };
  }
}

export function tokenizeForVault(value: string): string[] {
  const stop = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'uma', 'com', 'para', 'por', 'que', 'dos', 'das']);
  return [...new Set(
    String(value || '')
      .toLowerCase()
      .match(/[\p{L}\p{N}_]{3,}/gu) || [],
  )].filter((token) => !stop.has(token)).slice(0, 64);
}

export function blindIndexToken(token: string, key: Buffer): string {
  return crypto.createHmac('sha256', key).update(token).digest('hex').slice(0, 32);
}

function probeFts5(db: SqliteDatabase): boolean {
  try {
    db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS temp._zavorth_fts5_probe USING fts5(x); DROP TABLE temp._zavorth_fts5_probe;`);
    return true;
  } catch {
    return false;
  }
}
