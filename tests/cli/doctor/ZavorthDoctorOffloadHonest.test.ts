import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import DatabaseLib from 'better-sqlite3';
import { Database } from '../../../src/shared/infrastructure/storage/Database.js';
import { buildZavorthDoctorPremiumSnapshot } from '../../../src/presentation/cli/doctor/ZavorthDoctorCheckRegistry.js';

describe('Database Health Offload & Honest Doctor Evaluation', () => {
  let tempDir: string;
  let dataDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-doctor-test-'));
    dataDir = path.join(tempDir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // cleanup safety
    }
  });

  it('inspectHealthBatch inspects multiple SQLite databases and detects active WAL state', () => {
    const dbPath = path.join(dataDir, 'main.db');
    const db = new DatabaseLib(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT);');
    db.prepare('INSERT INTO users VALUES (?, ?)').run('u1', 'Alice');
    db.close();

    // Verify file and WAL existence
    expect(fs.existsSync(dbPath)).toBe(true);

    const reports = Database.inspectHealthBatch({ dataDir });
    expect(reports.length).toBeGreaterThanOrEqual(1);

    const mainReport = reports.find((r) => r.databaseName === 'main.db');
    expect(mainReport).toBeDefined();
    expect(mainReport?.integrity).toBe('ok');
    expect(mainReport?.tablesCount).toBe(1);
    expect(mainReport?.reparable).toBe(false);
    expect(mainReport?.walState === 'normal_active' || mainReport?.walState === 'none').toBe(true);
  });

  it('honestly treats active WAL <= 32MB as normal and healthy without triggering false --fix', () => {
    const dbPath = path.join(dataDir, 'active.sqlite');
    const db = new DatabaseLib(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE logs (id INTEGER PRIMARY KEY, msg TEXT);');
    db.close();

    // Simulate normal active WAL file (100KB)
    const walPath = path.join(dataDir, 'active.sqlite-wal');
    fs.writeFileSync(walPath, Buffer.alloc(100 * 1024, 0x1));

    const reports = Database.inspectHealthBatch({ dataDir });
    const activeReport = reports.find((r) => r.databaseName === 'active.sqlite');
    expect(activeReport?.walState).toBe('normal_active');
    expect(activeReport?.reparable).toBe(false);

    // Run doctor check against this project directory
    const snapshot = buildZavorthDoctorPremiumSnapshot({ projectRoot: tempDir });
    const sqliteCheck = snapshot.checks.find((c) => c.id === 'sqlite-integrity');

    expect(sqliteCheck).toBeDefined();
    expect(sqliteCheck?.status).toBe('pass');
    expect(sqliteCheck?.fixCommand).toBeNull();
    expect(sqliteCheck?.summary).toContain('passed integrity check');
  });

  it('detects large stale WAL (>64MB) and flags repairable warning with actionable checkpoint command', () => {
    const dbPath = path.join(dataDir, 'heavy.sqlite');
    const db = new DatabaseLib(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE entries (id INTEGER PRIMARY KEY, payload TEXT);');
    db.close();

    // Simulate large stale WAL file (70MB)
    const walPath = path.join(dataDir, 'heavy.sqlite-wal');
    const fd = fs.openSync(walPath, 'w');
    fs.ftruncateSync(fd, 70 * 1024 * 1024);
    fs.closeSync(fd);

    const reports = Database.inspectHealthBatch({ dataDir });
    const heavyReport = reports.find((r) => r.databaseName === 'heavy.sqlite');
    expect(heavyReport?.walState).toBe('stale_large');
    expect(heavyReport?.reparable).toBe(true);

    const snapshot = buildZavorthDoctorPremiumSnapshot({ projectRoot: tempDir });
    const sqliteCheck = snapshot.checks.find((c) => c.id === 'sqlite-integrity');

    expect(sqliteCheck?.status).toBe('warn');
    expect(sqliteCheck?.fixCommand).toContain('wal_checkpoint');
  });

  it('detects orphaned WAL files without base database and flags clean-up warning', () => {
    // Create an orphaned WAL file with no parent .db
    const orphanedWalPath = path.join(dataDir, 'deleted-parent.db-wal');
    fs.writeFileSync(orphanedWalPath, 'orphaned content');

    const reports = Database.inspectHealthBatch({ dataDir });
    const orphanReport = reports.find((r) => r.walState === 'orphaned');
    expect(orphanReport).toBeDefined();
    expect(orphanReport?.orphanedFiles).toContain(orphanedWalPath);
    expect(orphanReport?.reparable).toBe(true);

    const snapshot = buildZavorthDoctorPremiumSnapshot({ projectRoot: tempDir });
    const sqliteCheck = snapshot.checks.find((c) => c.id === 'sqlite-integrity');

    expect(sqliteCheck?.status).toBe('warn');
    expect(sqliteCheck?.summary).toContain('Detected orphaned WAL/SHM file(s)');
    expect(sqliteCheck?.fixCommand).toContain('Remove orphaned .db-wal files');
  });
});
