import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Database } from '../../src/shared/infrastructure/storage/Database.js';
import { config } from '../../src/shared/config/index.js';
import DatabaseLib from 'better-sqlite3';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('DatabaseEncryption', () => {
  let tmpDirs: string[] = [];
  const originalDbPath = config.dbPath;
  const originalDbKey = config.dbEncryptionKey;
  const originalDbKeyFile = config.dbEncryptionKeyFile;
  const originalEnvMode = process.env.ZAVORTH_DB_SQLCIPHER_MODE;

  beforeEach(() => {
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
  });

  afterEach(() => {
    // Reset instance and close
    try {
      Database.instance?.close();
    } catch {
      // Ignore
    }
    Database.instance = null;
    (asPartial(Database)).initPromise = null;

    // Restore original config
    config.dbPath = originalDbPath;
    config.dbEncryptionKey = originalDbKey;
    config.dbEncryptionKeyFile = originalDbKeyFile;
    if (originalEnvMode !== undefined) {
      process.env.ZAVORTH_DB_SQLCIPHER_MODE = originalEnvMode;
    } else {
      delete process.env.ZAVORTH_DB_SQLCIPHER_MODE;
    }

    // Clean temp directories
    for (const dir of tmpDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    }
    tmpDirs = [];
  });

  const getTempDbPath = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-db-test-'));
    tmpDirs.push(root);
    return path.join(root, 'zavorth.db');
  };

  it('initializes a standard unencrypted SQLite database when mode is off', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'off';

    const db = await Database.getInstance();
    expect(db).toBeDefined();

    // Verify we can write and read
    db.run('INSERT INTO snippets (user_id, name, content) VALUES (?, ?, ?)', ['user1', 'snippet1', 'content1']);
    const record = db.get('SELECT * FROM snippets WHERE name = ?', ['snippet1']);
    expect(record).toEqual(expect.objectContaining({
      user_id: 'user1',
      name: 'snippet1',
      content: 'content1',
    }));

    db.close();

    // Verify it is unencrypted by reading it directly via standard better-sqlite3
    const directDb = new DatabaseLib(testDbPath);
    const directRecord = directDb.prepare('SELECT * FROM snippets WHERE name = ?').get('snippet1');
    expect(directRecord).toBeDefined();
    directDb.close();
  });

  it('waits for a peer process instead of failing the WAL switch with a lock error', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'off';

    // The peer opens the file in rollback-journal mode and holds a read
    // transaction. Switching to WAL needs the exclusive lock it owns, so the
    // busy timeout has to carry the parent through the peer's commit.
    const peerScript = [
      "const Database = require('better-sqlite3');",
      'const db = new Database(process.argv[1]);',
      "db.exec('BEGIN');",
      "db.prepare('SELECT name FROM sqlite_master').all();",
      "process.stdout.write('locked\\n');",
      'setTimeout(() => { db.exec(\'COMMIT\'); db.close(); }, 300);',
    ].join('\n');
    const peer = spawn(process.execPath, ['-e', peerScript, testDbPath], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        peer.once('error', reject);
        peer.once('exit', (code) => {
          reject(new Error(`Peer exited before locking the database (code ${String(code)}).`));
        });
        peer.stdout.once('data', (chunk) => {
          if (String(chunk).includes('locked')) {
            resolve();
            return;
          }
          reject(new Error(`Unexpected peer output: ${String(chunk)}`));
        });
      });

      const db = Database.getInstanceSync();
      expect(db.getRawDb().pragma('journal_mode', { simple: true })).toBe('wal');
      db.close();
    } finally {
      peer.kill();
    }
  });

  it('initializes an encrypted database and blocks unkeyed access when mode is required/opportunistic', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;
    config.dbEncryptionKey = 'my-super-secret-encryption-key-for-database-testing';
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'required';

    const db = await Database.getInstance();
    expect(db).toBeDefined();

    db.run('INSERT INTO snippets (user_id, name, content) VALUES (?, ?, ?)', ['user2', 'snippet2', 'content2']);
    const record = db.get('SELECT * FROM snippets WHERE name = ?', ['snippet2']);
    expect(record).toEqual(expect.objectContaining({
      user_id: 'user2',
      name: 'snippet2',
    }));

    db.close();

    // Try to open it directly without a key using standard better-sqlite3
    // It should throw an error because the file is encrypted
    expect(() => {
      const directDb = new DatabaseLib(testDbPath);
      directDb.prepare('SELECT * FROM snippets').all();
      directDb.close();
    }).toThrow();
  });

  it('transparently migrates an unencrypted database to encrypted on startup', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;

    // 1. Create a plaintext database first
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'off';
    let db = await Database.getInstance();
    db.run('INSERT INTO snippets (user_id, name, content) VALUES (?, ?, ?)', ['user3', 'snippet3', 'content3']);
    db.close();

    // 2. Open it with encryption mode enabled
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
    config.dbEncryptionKey = 'migration-test-key-1234';
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'required';

    db = await Database.getInstance();
    expect(db).toBeDefined();

    // Verify existing data is preserved
    const record = db.get('SELECT * FROM snippets WHERE name = ?', ['snippet3']);
    expect(record).toEqual(expect.objectContaining({
      user_id: 'user3',
      name: 'snippet3',
      content: 'content3',
    }));

    db.close();

    // 3. Verify it is now fully encrypted (unkeyed access throws error)
    expect(() => {
      const directDb = new DatabaseLib(testDbPath);
      directDb.prepare('SELECT * FROM snippets').all();
      directDb.close();
    }).toThrow();
  });

  it('dynamically rotates the encryption key and updates configuration', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;
    const oldKey = 'initial-encryption-key-1234';
    const newKey = 'rotated-encryption-key-5678';

    config.dbEncryptionKey = oldKey;
    process.env.ZAVORTH_DB_SQLCIPHER_MODE = 'required';

    // 1. Initialize DB with old key
    let db = await Database.getInstance();
    expect(db).toBeDefined();

    // Insert test data
    db.run('INSERT INTO snippets (user_id, name, content) VALUES (?, ?, ?)', ['user4', 'snippet4', 'content4']);

    // 2. Rotate to new key
    db.rotateKey(newKey);

    // Verify we can still read the data on the active connection
    const record = db.get('SELECT * FROM snippets WHERE name = ?', ['snippet4']);
    expect(record).toEqual(expect.objectContaining({
      user_id: 'user4',
      name: 'snippet4',
      content: 'content4',
    }));

    // Verify config is updated
    expect(config.dbEncryptionKey).toBe(newKey);

    // Close the database
    db.close();

    // 3. Verify that old key fails to open the database
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
    config.dbEncryptionKey = oldKey;

    await expect(Database.getInstance()).rejects.toThrow();

    // 4. Verify that new key successfully opens the database and retrieves the data
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
    config.dbEncryptionKey = newKey;

    db = await Database.getInstance();
    expect(db).toBeDefined();

    const recordAfterRotation = db.get('SELECT * FROM snippets WHERE name = ?', ['snippet4']);
    expect(recordAfterRotation).toEqual(expect.objectContaining({
      user_id: 'user4',
      name: 'snippet4',
      content: 'content4',
    }));

    db.close();
  });
});
