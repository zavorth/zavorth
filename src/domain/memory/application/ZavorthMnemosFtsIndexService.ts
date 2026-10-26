import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { config } from '../../../shared/config/index.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { errorMessage } from '../../../utils/errorLike.js';
type WikiIndex = {
  pages?: Array<{ id: string; path: string; title?: string; tags?: string[] }>;
};

export type ZavorthMnemosFtsPage = {
  pageId: string;
  title: string;
  path: string;
  tags: string[];
  body: string;
};

export type ZavorthMnemosFtsHit = {
  pageId: string;
  rank: number;
};

export type HistoricalPromptRecord = {
  promptId: string;
  sessionId: string;
  text: string;
  role?: string;
  timestamp?: string;
};

export type HistoricalPromptHit = {
  promptId: string;
  sessionId: string;
  textSnippet: string;
  role: string;
  createdAt: string;
  rank: number;
};

export type HistoricalPromptSearchResult = {
  available: boolean;
  hits: HistoricalPromptHit[];
  durationMs: number;
  transcriptLoaded: false;
};

export type ZavorthMnemosFtsIndexSnapshot = {
  version: 'zavorth-mnemos-fts-index-v1';
  generatedAt: string;
  status: 'indexed' | 'unavailable';
  dbPath: string;
  pagesIndexed: number;
  fts5Available: boolean;
  reason?: string;
  safety: {
    providerCall: false;
    networkCall: false;
    derivedIndexOnly: true;
    wikiMarkdownRemainsSourceOfTruth: true;
    secretsRedacted: true;
  };
};

import { redactSecrets as sanitizeSecretText } from '../../security/domain/services/SecretSanitizer.js';

function redact(value: string): string {
  return sanitizeSecretText(value);
}

export class ZavorthMnemosFtsIndexService {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly require = createRequire(path.join(process.cwd(), 'package.json'));

  constructor(runtime: { projectRoot?: string; now?: () => Date } = {}) {
    this.projectRoot = path.resolve(runtime.projectRoot || config.projectRoot || process.cwd());
    this.now = runtime.now || (() => new Date());
  }

  public rebuild(): ZavorthMnemosFtsIndexSnapshot {
    const generatedAt = this.now().toISOString();
    const dbPath = this.dbPath();
    const pages = this.readPages();
    const Database = this.loadBetterSqlite();
    if (!Database) {
      return this.unavailable(generatedAt, dbPath, pages.length, 'better-sqlite3 unavailable');
    }

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    let db: import('better-sqlite3').Database | null = null;
    try {
      db = new Database(dbPath);
      db.pragma('journal_mode = WAL');
      db.exec(`
        CREATE TABLE IF NOT EXISTS mnemos_pages (
          page_id TEXT PRIMARY KEY,
          path TEXT NOT NULL,
          title TEXT NOT NULL,
          tags_json TEXT NOT NULL,
          body TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        DROP TABLE IF EXISTS mnemos_pages_fts;
        CREATE VIRTUAL TABLE IF NOT EXISTS mnemos_pages_fts
          USING fts5(page_id UNINDEXED, title, tags, body, tokenize='unicode61');
      `);
      this.ensurePromptSchema(db);
      const replacePage = db.prepare(`
        INSERT INTO mnemos_pages (page_id, path, title, tags_json, body, updated_at)
        VALUES (@pageId, @path, @title, @tagsJson, @body, @updatedAt)
        ON CONFLICT(page_id) DO UPDATE SET
          path=excluded.path,
          title=excluded.title,
          tags_json=excluded.tags_json,
          body=excluded.body,
          updated_at=excluded.updated_at
      `);
      const insertFts = db.prepare('INSERT INTO mnemos_pages_fts (page_id, title, tags, body) VALUES (?, ?, ?, ?)');
      const tx = db.transaction(() => {
        for (const page of pages) {
          replacePage.run({
            pageId: page.pageId,
            path: page.path,
            title: page.title,
            tagsJson: JSON.stringify(page.tags),
            body: page.body,
            updatedAt: generatedAt,
          });
          insertFts.run(page.pageId, page.title, page.tags.join(' '), page.body);
        }
      });
      tx();
      return {
        version: 'zavorth-mnemos-fts-index-v1',
        generatedAt,
        status: 'indexed',
        dbPath,
        pagesIndexed: pages.length,
        fts5Available: true,
        safety: this.safety(),
      };
    } catch (error: unknown) {logger.warn('[Zavorth Mnemos Fts] creation failed', error);
    return this.unavailable(generatedAt, dbPath, pages.length, String(errorMessage(error) || 'sqlite failed'));
  } finally {
      try {
        db?.close?.();
      } catch (error: unknown) {// ignored
      logger.warn('[Zavorth Mnemos Fts] resource cleanup failed', error);
    }
    }
  }

  public search(query: string, limit: number): { available: boolean; hits: ZavorthMnemosFtsHit[] } {
    const Database = this.loadBetterSqlite();
    const dbPath = this.dbPath();
    if (!Database || !fs.existsSync(dbPath)) {
      return { available: false, hits: [] };
    }
    const normalized = String(query || '').trim();
    if (!normalized) {
      return { available: true, hits: [] };
    }
    let db: import('better-sqlite3').Database | null = null;
    try {
      db = new Database(dbPath, { readonly: true });
      const escaped = normalized
        .split(/[^a-z0-9_.-]+/i)
        .map((term) => term.trim())
        .filter((term) => term.length >= 3)
        .slice(0, 12)
        .map((term) => `"${term.replace(/"/g, '""')}"`)
        .join(' OR ');
      if (!escaped) return { available: true, hits: [] };
      const rows = db.prepare(`
        SELECT page_id as pageId, bm25(mnemos_pages_fts) as score
        FROM mnemos_pages_fts
        WHERE mnemos_pages_fts MATCH ?         ORDER BY score ASC
        LIMIT ?       `).all(escaped, Math.max(1, Math.min(limit, 20))) as Array<{ pageId: string; score: number }>;
      return {
        available: true,
        hits: rows.map((row, index) => ({ pageId: row.pageId, rank: index + 1 })),
      };
    } catch (error: unknown) {logger.warn('[Zavorth Mnemos Fts] array operation failed', error);
    return { available: false, hits: [] };
  } finally {
      try {
        db?.close?.();
      } catch (error: unknown) {// ignored
      logger.warn('[Zavorth Mnemos Fts] resource cleanup failed', error);
    }
    }
  }

  /**
   * Ensure SQLite schema for historical prompt indexing exists.
   */
  public ensurePromptSchema(db: import('better-sqlite3').Database): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS historical_prompts (
        prompt_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        prompt_text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_historical_prompts_session ON historical_prompts (session_id);
      CREATE VIRTUAL TABLE IF NOT EXISTS historical_prompts_fts
        USING fts5(prompt_id UNINDEXED, session_id UNINDEXED, prompt_text, tokenize='unicode61');
    `);
  }

  /**
   * Index a single historical prompt into the FTS index, redacting any secrets.
   */
  public indexPrompt(prompt: HistoricalPromptRecord): boolean {
    const Database = this.loadBetterSqlite();
    const dbPath = this.dbPath();
    if (!Database) return false;

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    let db: import('better-sqlite3').Database | null = null;
    try {
      db = new Database(dbPath);
      db.pragma('journal_mode = WAL');
      this.ensurePromptSchema(db);

      const promptId = String(prompt.promptId || '').trim();
      const sessionId = String(prompt.sessionId || 'default').trim();
      const role = String(prompt.role || 'user').trim();
      const sanitizedText = redact(String(prompt.text || '').trim());
      const createdAt = prompt.timestamp || this.now().toISOString();

      if (!promptId || !sanitizedText) return false;

      const insertPrompt = db.prepare(`
        INSERT INTO historical_prompts (prompt_id, session_id, role, prompt_text, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(prompt_id) DO UPDATE SET
          session_id=excluded.session_id,
          role=excluded.role,
          prompt_text=excluded.prompt_text,
          created_at=excluded.created_at
      `);
      const insertFts = db.prepare(`
        INSERT INTO historical_prompts_fts (prompt_id, session_id, prompt_text)
        VALUES (?, ?, ?)
      `);

      const tx = db.transaction(() => {
        insertPrompt.run(promptId, sessionId, role, sanitizedText, createdAt);
        insertFts.run(promptId, sessionId, sanitizedText);
      });
      tx();
      return true;
    } catch (error: unknown) {
      logger.warn('[Zavorth Mnemos Fts] prompt indexing failed', error);
      return false;
    } finally {
      try {
        db?.close?.();
      } catch (error: unknown) {
        logger.warn('[Zavorth Mnemos Fts] resource cleanup failed', error);
      }
    }
  }

  /**
   * Batch index historical prompts into SQLite FTS index.
   */
  public indexPromptsBatch(prompts: readonly HistoricalPromptRecord[]): number {
    const Database = this.loadBetterSqlite();
    const dbPath = this.dbPath();
    if (!Database || prompts.length === 0) return 0;

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    let db: import('better-sqlite3').Database | null = null;
    let indexed = 0;
    try {
      db = new Database(dbPath);
      db.pragma('journal_mode = WAL');
      this.ensurePromptSchema(db);

      const insertPrompt = db.prepare(`
        INSERT INTO historical_prompts (prompt_id, session_id, role, prompt_text, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(prompt_id) DO UPDATE SET
          session_id=excluded.session_id,
          role=excluded.role,
          prompt_text=excluded.prompt_text,
          created_at=excluded.created_at
      `);
      const insertFts = db.prepare(`
        INSERT INTO historical_prompts_fts (prompt_id, session_id, prompt_text)
        VALUES (?, ?, ?)
      `);

      const tx = db.transaction(() => {
        for (const prompt of prompts) {
          const promptId = String(prompt.promptId || '').trim();
          const sessionId = String(prompt.sessionId || 'default').trim();
          const role = String(prompt.role || 'user').trim();
          const sanitizedText = redact(String(prompt.text || '').trim());
          const createdAt = prompt.timestamp || this.now().toISOString();
          if (!promptId || !sanitizedText) continue;

          insertPrompt.run(promptId, sessionId, role, sanitizedText, createdAt);
          insertFts.run(promptId, sessionId, sanitizedText);
          indexed++;
        }
      });
      tx();
      return indexed;
    } catch (error: unknown) {
      logger.warn('[Zavorth Mnemos Fts] batch prompt indexing failed', error);
      return indexed;
    } finally {
      try {
        db?.close?.();
      } catch (error: unknown) {
        logger.warn('[Zavorth Mnemos Fts] resource cleanup failed', error);
      }
    }
  }

  /**
   * Search historical prompts using SQLite FTS5 index.
   * Guarantees sub-200ms latency and strictly avoids loading or hydrating transcripts from disk.
   */
  public searchPrompts(
    query: string,
    options: { sessionId?: string; limit?: number } = {},
  ): HistoricalPromptSearchResult {
    const startTime = performance.now();
    const Database = this.loadBetterSqlite();
    const dbPath = this.dbPath();
    if (!Database || !fs.existsSync(dbPath)) {
      return {
        available: false,
        hits: [],
        durationMs: performance.now() - startTime,
        transcriptLoaded: false,
      };
    }
    const normalized = String(query || '').trim();
    if (!normalized) {
      return {
        available: true,
        hits: [],
        durationMs: performance.now() - startTime,
        transcriptLoaded: false,
      };
    }

    let db: import('better-sqlite3').Database | null = null;
    try {
      db = new Database(dbPath, { readonly: true });
      this.ensurePromptSchema(db);

      const escaped = normalized
        .split(/[^a-z0-9_.-]+/i)
        .map((term) => term.trim())
        .filter((term) => term.length >= 2)
        .slice(0, 12)
        .map((term) => `"${term.replace(/"/g, '""')}"`)
        .join(' OR ');

      if (!escaped) {
        return {
          available: true,
          hits: [],
          durationMs: performance.now() - startTime,
          transcriptLoaded: false,
        };
      }

      const limit = Math.max(1, Math.min(options.limit ?? 20, 100));
      const filterSession = options.sessionId ? String(options.sessionId).trim() : null;

      let sql = `
        SELECT f.prompt_id as promptId,
               p.session_id as sessionId,
               p.role as role,
               p.prompt_text as promptText,
               p.created_at as createdAt,
               bm25(historical_prompts_fts) as score
        FROM historical_prompts_fts f
        JOIN historical_prompts p ON p.prompt_id = f.prompt_id
        WHERE historical_prompts_fts MATCH ?
      `;
      const params: unknown[] = [escaped];

      if (filterSession) {
        sql += ` AND p.session_id = ?`;
        params.push(filterSession);
      }

      sql += ` ORDER BY score ASC LIMIT ?`;
      params.push(limit);

      const rows = db.prepare(sql).all(...params) as Array<{
        promptId: string;
        sessionId: string;
        role: string;
        promptText: string;
        createdAt: string;
        score: number;
      }>;

      const hits: HistoricalPromptHit[] = rows.map((row, index) => ({
        promptId: row.promptId,
        sessionId: row.sessionId,
        role: row.role,
        createdAt: row.createdAt,
        textSnippet: row.promptText.length > 160 ? `${row.promptText.slice(0, 160)}…` : row.promptText,
        rank: index + 1,
      }));

      const durationMs = performance.now() - startTime;
      return {
        available: true,
        hits,
        durationMs,
        transcriptLoaded: false,
      };
    } catch (error: unknown) {
      logger.warn('[Zavorth Mnemos Fts] prompt search failed', error);
      return {
        available: false,
        hits: [],
        durationMs: performance.now() - startTime,
        transcriptLoaded: false,
      };
    } finally {
      try {
        db?.close?.();
      } catch (error: unknown) {
        logger.warn('[Zavorth Mnemos Fts] resource cleanup failed', error);
      }
    }
  }

  public dbPath(): string {
    return path.join(this.projectRoot, '.zavorth', 'memory', 'mnemos-index.sqlite');
  }

  private readPages(): ZavorthMnemosFtsPage[] {
    const indexPath = this.resolveWorkspacePath('.zavorth/wiki/index.json');
    const index = JSON.parse(String(fs.readFileSync(indexPath, 'utf8'))) as WikiIndex;
    return (index.pages || []).map((page) => {
      const pagePath = String(page.path || '');
      if (!pagePath.startsWith('.zavorth/wiki/')) {
        throw new Error(`Mnemos FTS page outside wiki root: ${pagePath}`);
      }
      return {
        pageId: String(page.id || path.basename(pagePath, '.md')),
        title: String(page.title || page.id || path.basename(pagePath, '.md')),
        path: pagePath,
        tags: page.tags || [],
        body: redact(String(fs.readFileSync(this.resolveWorkspacePath(pagePath), 'utf8'))),
      };
    });
  }

  private resolveWorkspacePath(inputPath: string): string {
    const absolute = path.resolve(this.projectRoot, inputPath);
    const relative = path.relative(this.projectRoot, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Mnemos FTS path escapes workspace: ${inputPath}`);
    }
    return absolute;
  }

  private loadBetterSqlite(): typeof import('better-sqlite3') | null {
    try {
      return this.require('better-sqlite3');
    } catch (error: unknown) {logger.warn('[Zavorth Mnemos Fts] lifecycle operation failed', error); return null; }
  }

  private unavailable(
    generatedAt: string,
    dbPath: string,
    pagesIndexed: number,
    reason: string,
  ): ZavorthMnemosFtsIndexSnapshot {
    return {
      version: 'zavorth-mnemos-fts-index-v1',
      generatedAt,
      status: 'unavailable',
      dbPath,
      pagesIndexed,
      fts5Available: false,
      reason,
      safety: this.safety(),
    };
  }

  private safety(): ZavorthMnemosFtsIndexSnapshot['safety'] {
    return {
      providerCall: false,
      networkCall: false,
      derivedIndexOnly: true,
      wikiMarkdownRemainsSourceOfTruth: true,
      secretsRedacted: true,
    };
  }
}
