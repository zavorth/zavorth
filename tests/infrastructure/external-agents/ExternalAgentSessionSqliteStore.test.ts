import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import BetterSqlite3 from 'better-sqlite3';
import {
  ExternalAgentSessionSqliteStore,
} from '../../../src/shared/infrastructure/external-agents/ExternalAgentSessionSqliteStore.js';
import {
  ExternalAgentSessionStore,
} from '../../../src/shared/infrastructure/external-agents/ExternalAgentSessionStore.js';

describe('ExternalAgentSessionSqliteStore (PLANO-5 L4 / U3)', () => {
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-sqlite-test-'));
    dbPath = path.join(tempDir, 'sessions.sqlite');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('saves and loads active session bindings in SQLite', () => {
    const store = new ExternalAgentSessionSqliteStore({
      projectRoot: tempDir,
      dbPath,
      now: () => new Date('2026-06-01T12:00:00.000Z'),
    });

    const saved = store.save('profile-coder', 'cli', 'session-12345', 'flag');
    expect(saved.profileId).toBe('profile-coder');
    expect(saved.sessionId).toBe('session-12345');
    expect(saved.transportKind).toBe('cli');
    expect(saved.useCount).toBe(1);

    const loaded = store.load('profile-coder');
    expect(loaded).not.toBeNull();
    expect(loaded?.sessionId).toBe('session-12345');
    expect(loaded?.useCount).toBe(1);

    // Increment on second save
    const second = store.save('profile-coder', 'cli', 'session-12345', 'flag');
    expect(second.useCount).toBe(2);

    store.close();
  });

  it('updates session status and ignores expired sessions in load()', () => {
    const store = new ExternalAgentSessionSqliteStore({
      projectRoot: tempDir,
      dbPath,
    });

    store.save('profile-expired', 'cli', 'sess-exp', 'flag');
    expect(store.load('profile-expired')).not.toBeNull();

    store.updateStatus('profile-expired', 'expired');

    // load() only returns active sessions for resumption
    expect(store.load('profile-expired')).toBeNull();

    // loadRecord() returns the full record including expired status
    const record = store.loadRecord('profile-expired');
    expect(record?.status).toBe('expired');

    store.close();
  });

  it('migrates legacy JSON session files and purges them immediately', () => {
    const legacyDir = path.join(tempDir, 'data', 'runtime', 'external-agent-sessions');
    fs.mkdirSync(legacyDir, { recursive: true });

    const legacyFile = path.join(legacyDir, 'legacy-agent.json');
    const legacyPayload = {
      schemaVersion: 1,
      binding: {
        profileId: 'legacy-agent',
        transportKind: 'cli',
        sessionId: 'sess-migrated-999',
        createdAt: '2026-05-01T10:00:00.000Z',
        lastUsedAt: '2026-05-02T10:00:00.000Z',
        useCount: 5,
      },
    };
    fs.writeFileSync(legacyFile, JSON.stringify(legacyPayload), 'utf8');
    expect(fs.existsSync(legacyFile)).toBe(true);

    const store = new ExternalAgentSessionSqliteStore({
      projectRoot: tempDir,
      dbPath,
    });

    const migratedCount = store.migrateLegacyJsonFilesOneShot(legacyDir);
    expect(migratedCount).toBe(1);

    // Verify record in SQLite
    const migrated = store.load('legacy-agent');
    expect(migrated).not.toBeNull();
    expect(migrated?.sessionId).toBe('sess-migrated-999');
    expect(migrated?.useCount).toBe(5);

    // Verify atomic purge of the old JSON file (Zero Dead Code)
    expect(fs.existsSync(legacyFile)).toBe(false);

    store.close();
  });

  it('probes and expires inactive sessions at startup', () => {
    const store = new ExternalAgentSessionSqliteStore({
      projectRoot: tempDir,
      dbPath,
    });

    store.save('agent-alive', 'cli', 'sess-alive', 'flag');
    store.save('agent-dead', 'cli', 'sess-dead', 'flag');

    const result = store.probeAndExpireSessions((session) => session.profileId === 'agent-alive');
    expect(result.checked).toBe(2);
    expect(result.expired).toBe(1);

    expect(store.load('agent-alive')).not.toBeNull();
    expect(store.load('agent-dead')).toBeNull();

    store.close();
  });

  it('ensures ExternalAgentSessionStore delegates to SQLite seamlessly', () => {
    const sqliteStore = new ExternalAgentSessionSqliteStore({
      projectRoot: tempDir,
      dbPath,
    });

    const sessionStore = new ExternalAgentSessionStore({
      projectRoot: tempDir,
      sqliteStore,
    });

    sessionStore.save('compat-profile', 'cli', 'sess-compat', 'flag');
    const loaded = sessionStore.load('compat-profile');
    expect(loaded).not.toBeNull();
    expect(loaded?.sessionId).toBe('sess-compat');

    sessionStore.clear('compat-profile');
    expect(sessionStore.load('compat-profile')).toBeNull();

    sessionStore.close();
  });
});
