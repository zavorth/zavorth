/**
 * CI guard for persisted format versions (FASE 0.6).
 * Fails when on-disk stamps drift from FORMAT_VERSIONS: a fresh store must
 * stamp the catalog version, a stale stamp must upgrade on reopen, and the
 * recorder header must match the catalog.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import { FORMAT_VERSIONS, assertFormatVersion, type FormatVersionName } from '../src/shared/runtime/core/formatVersions.ts.js';
import { SessionPersistenceStore } from '../src/domain/execution/infrastructure/sessions/SessionPersistenceStore.ts.js';
import { SessionRecorder } from '../src/domain/execution/infrastructure/sessions/v2/SessionRecorder.ts.js';
import type { AgentState } from '../src/domain/execution/infrastructure/sessions/v2/AgentState.ts.js';

const nodeRequire = createRequire(import.meta.url);

type SqliteStatement = {
  get(...params: unknown[]): unknown;
  run(...params: unknown[]): unknown;
};
type SqliteDb = {
  prepare(sql: string): SqliteStatement;
  close(): void;
};
type SqliteConstructor = new (filename: string) => SqliteDb;

const Database = nodeRequire('better-sqlite3') as SqliteConstructor;

const failures: string[] = [];

function guard(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`[format-versions] OK   ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${name}: ${message}`);
    console.log(`[format-versions] FAIL ${name}: ${message}`);
  }
}

function readStamp(dbFile: string): number | undefined {
  const db = new Database(dbFile);
  try {
    const row = db.prepare('SELECT version FROM schema_version LIMIT 1').get() as { version: number } | undefined;
    return row?.version;
  } finally {
    db.close();
  }
}

async function verifySessionPersistence(): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-format-versions-'));
  try {
    const dbFile = path.join(tmp, 'sessions.sqlite');

    const fresh = new SessionPersistenceStore({ dbPath: tmp });
    await fresh.initialize();
    fresh.close();

    guard('session-persistence fresh stamp', () => {
      assertFormatVersion('session-persistence', readStamp(dbFile) ?? -1);
    });

    guard('session-persistence required tables', () => {
      const db = new Database(dbFile);
      try {
        const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>;
        const names = new Set(rows.map((r) => r.name));
        const required = ['schema_version', 'sessions', 'memory_chunks', 'transcript_entries'];
        const missing = required.filter((table) => !names.has(table));
        if (missing.length > 0) throw new Error(`missing tables: ${missing.join(', ')}`);
      } finally {
        db.close();
      }
    });

    const stale = new Database(dbFile);
    try {
      stale
        .prepare('UPDATE schema_version SET version = ?')
        .run(FORMAT_VERSIONS['session-persistence'] - 1);
    } finally {
      stale.close();
    }

    const reopened = new SessionPersistenceStore({ dbPath: tmp });
    await reopened.initialize();
    reopened.close();

    guard('session-persistence stale stamp upgrades on reopen', () => {
      assertFormatVersion('session-persistence', readStamp(dbFile) ?? -1);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function verifySessionRecorder(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-format-recorder-'));
  try {
    const recorder = new SessionRecorder('format-versions-verify', tmp);
    const session = {
      getState: () => ({}) as AgentState,
      getEvents: () => ({ on: () => undefined }),
    };
    recorder.startRecording(session);
    recorder.recordInput('x');
    const castPath = recorder.stopRecording();

    guard('session-recorder header', () => {
      if (!castPath) throw new Error('recording was not written');
      const loaded = SessionRecorder.loadRecording(castPath);
      if (!loaded) throw new Error(`could not load recording at ${castPath}`);
      assertFormatVersion('session-recorder', loaded.header.version);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function verifyCatalogShape(): void {
  guard('catalog shape', () => {
    const keys = (Object.keys(FORMAT_VERSIONS) as FormatVersionName[]).sort();
    const expected: FormatVersionName[] = [
      'external-agent-capability-import-receipt',
      'session-persistence',
      'session-recorder',
    ];
    if (JSON.stringify(keys) !== JSON.stringify(expected.sort())) {
      throw new Error(`unexpected keys: ${keys.join(', ')}`);
    }
    for (const key of keys) {
      const value: number = FORMAT_VERSIONS[key];
      if (!Number.isInteger(value) || value < 1) throw new Error(`${key}=${String(value)}`);
    }
  });
}

async function main(): Promise<void> {
  verifyCatalogShape();
  await verifySessionPersistence();
  verifySessionRecorder();

  if (failures.length > 0) {
    console.error(`[format-versions] ${failures.length} check(s) failed`);
    process.exitCode = 1;
    return;
  }
  console.log('[format-versions] all checks passed');
}

void main().catch((error: unknown) => {
  console.error('[format-versions] fatal:', error);
  process.exitCode = 1;
});
