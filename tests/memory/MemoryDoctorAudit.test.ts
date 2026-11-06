import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import DatabaseLib from 'better-sqlite3';
import { ZavorthUnifiedDoctorService } from '../../src/domain/governance/application/ZavorthUnifiedDoctorService.js';

describe('MemoryDoctorAudit (Fase 1.9 — Memory & Scoped Brain diagnostics)', () => {
  let tempDir: string;
  let dataDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mem-doc-'));
    dataDir = path.join(tempDir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    dbPath = path.join(dataDir, 'zavorth.db');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  });

  it('reports healthy when user_memory is partitioned and parallel tables are absent', async () => {
    const db = new DatabaseLib(dbPath);
    db.exec(`
      CREATE TABLE user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        scope_identity TEXT NOT NULL,
        scope_label TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL,
        embedding TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        metadata_json TEXT,
        recall_count INTEGER NOT NULL DEFAULT 0,
        UNIQUE(user_id, scope_id, key)
      );
      CREATE VIRTUAL TABLE user_memory_fts USING fts5(entry_id UNINDEXED, category, key, value, tokenize='unicode61');
      INSERT INTO user_memory (user_id, scope_id, scope_identity, scope_label, key, value, category, created_at, updated_at)
      VALUES ('u1', 'project:default/proj-a@anchor', 'project:default/proj-a', 'proj-a', 'k1', 'v1', 'general', '2026-11-06T00:00:00.000Z', '2026-11-06T00:00:00.000Z');
    `);
    db.close();

    const doctor = new ZavorthUnifiedDoctorService({ projectRoot: tempDir });
    const report = await doctor.runAudit();

    const memoryCategory = report.categories.find((c) => c.category === 'memory');
    expect(memoryCategory).toBeDefined();
    expect(memoryCategory?.status).toBe('ok');

    const schemaCheck = memoryCategory?.checks.find((c) => c.id === 'memory-schema-scope');
    expect(schemaCheck?.status).toBe('ok');
    expect(schemaCheck?.message).toContain('All records in user_memory strictly partitioned');

    const legacyCheck = memoryCategory?.checks.find((c) => c.id === 'memory-legacy-purge');
    expect(legacyCheck?.status).toBe('ok');
    expect(legacyCheck?.message).toContain('Zero obsolete parallel memory tables');
  });

  it('detects unscoped records and auto-repairs them with fix: true', async () => {
    const db = new DatabaseLib(dbPath);
    db.exec(`
      CREATE TABLE user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT,
        scope_identity TEXT,
        scope_label TEXT,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL,
        embedding TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        metadata_json TEXT,
        recall_count INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO user_memory (user_id, scope_id, key, value, category, created_at, updated_at)
      VALUES ('u1', NULL, 'k_orphan', 'val', 'general', '2026-11-06T00:00:00.000Z', '2026-11-06T00:00:00.000Z');
    `);
    db.close();

    const doctor = new ZavorthUnifiedDoctorService({ projectRoot: tempDir });
    
    // First run without fix: flags warning
    const auditWithoutFix = await doctor.runAudit({ fix: false });
    const memCat1 = auditWithoutFix.categories.find((c) => c.category === 'memory');
    const scopeCheck1 = memCat1?.checks.find((c) => c.id === 'memory-schema-scope');
    expect(scopeCheck1?.status).toBe('warning');
    expect(scopeCheck1?.message).toContain('Detected 1 unscoped row(s)');

    // Second run with fix: auto-repairs
    const auditWithFix = await doctor.runAudit({ fix: true });
    const memCat2 = auditWithFix.categories.find((c) => c.category === 'memory');
    const scopeCheck2 = memCat2?.checks.find((c) => c.id === 'memory-schema-scope');
    expect(scopeCheck2?.status).toBe('ok');
    expect(scopeCheck2?.repaired).toBe(true);
    expect(scopeCheck2?.message).toContain('Repaired 1 unscoped row(s)');

    // Verify row in DB was updated to canonical profile scope
    const verifyDb = new DatabaseLib(dbPath, { readonly: true });
    const row = verifyDb.prepare('SELECT scope_id FROM user_memory WHERE key = ?').get('k_orphan') as { scope_id: string };
    expect(row.scope_id).toBe('profile:default@profile');
    verifyDb.close();
  });

  it('detects residual legacy tables and drops them with fix: true', async () => {
    const db = new DatabaseLib(dbPath);
    db.exec(`
      CREATE TABLE user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE zavorth_learning_memory (id INTEGER PRIMARY KEY, fact TEXT);
      CREATE TABLE zavorth_learning_memory_fts (fact TEXT);
    `);
    db.close();

    const doctor = new ZavorthUnifiedDoctorService({ projectRoot: tempDir });

    // Without fix: warning
    const audit1 = await doctor.runAudit({ fix: false });
    const memCat1 = audit1.categories.find((c) => c.category === 'memory');
    const legacyCheck1 = memCat1?.checks.find((c) => c.id === 'memory-legacy-purge');
    expect(legacyCheck1?.status).toBe('warning');

    // With fix: drops tables
    const audit2 = await doctor.runAudit({ fix: true });
    const memCat2 = audit2.categories.find((c) => c.category === 'memory');
    const legacyCheck2 = memCat2?.checks.find((c) => c.id === 'memory-legacy-purge');
    expect(legacyCheck2?.status).toBe('ok');
    expect(legacyCheck2?.repaired).toBe(true);

    const verifyDb = new DatabaseLib(dbPath, { readonly: true });
    const tables = verifyDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>;
    const tableNames = tables.map((t) => t.name);
    expect(tableNames).not.toContain('zavorth_learning_memory');
    expect(tableNames).not.toContain('zavorth_learning_memory_fts');
    verifyDb.close();
  });
});
