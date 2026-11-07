import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EncryptedWalSentinelLeaseStore } from '../../../../src/domain/security/sentinel/wal/EncryptedWalSentinelLeaseStore.js';
import { ZavorthSentinelDaemon, getDefaultSentinelSocketPath } from '../../../../src/domain/security/sentinel/ZavorthSentinelDaemon.js';

describe('EncryptedWalSentinelLeaseStore', () => {
  let tempDir: string;
  let walFilePath: string;
  const encryptionKey = 'test-encryption-key-for-sentinel-wal-32bytes';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wal-test-'));
    walFilePath = path.join(tempDir, 'sentinel-leases.wal');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('records leases encrypted on disk and rehydrates active leases', async () => {
    const store = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const now = Date.now();
    await store.recordLease({
      leaseId: 'lease-101',
      secretKey: 'OPENAI_API_KEY',
      expiresAt: now + 60000,
      signature: 'sig-101',
      createdAt: now,
    });
    await store.close();

    // Verify file content is encrypted (does not contain plaintext secret or lease id)
    const rawContent = fs.readFileSync(walFilePath, 'utf8');
    expect(rawContent).not.toContain('OPENAI_API_KEY');
    expect(rawContent).not.toContain('lease-101');
    expect(rawContent.split(':').length).toBe(3);

    // Rehydrate with a fresh store instance (simulating daemon restart)
    const restoredStore = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const active = await restoredStore.rehydrate(now + 1000);
    expect(active.size).toBe(1);
    expect(active.get('lease-101')).toEqual({
      secretKey: 'OPENAI_API_KEY',
      expiresAt: now + 60000,
      signature: 'sig-101',
    });
    await restoredStore.close();
  });

  it('prunes consumed and revoked leases upon rehydration', async () => {
    const store = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const now = Date.now();
    await store.recordLease({
      leaseId: 'lease-consume',
      secretKey: 'KEY_A',
      expiresAt: now + 60000,
      signature: 'sig-a',
      createdAt: now,
    });
    await store.recordLease({
      leaseId: 'lease-revoke',
      secretKey: 'KEY_B',
      expiresAt: now + 60000,
      signature: 'sig-b',
      createdAt: now,
    });
    await store.recordLease({
      leaseId: 'lease-keep',
      secretKey: 'KEY_C',
      expiresAt: now + 60000,
      signature: 'sig-c',
      createdAt: now,
    });

    await store.consumeLease('lease-consume');
    await store.revokeLease('lease-revoke');
    await store.close();

    const restoredStore = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const active = await restoredStore.rehydrate(now + 1000);
    expect(active.size).toBe(1);
    expect(active.has('lease-consume')).toBe(false);
    expect(active.has('lease-revoke')).toBe(false);
    expect(active.has('lease-keep')).toBe(true);
    await restoredStore.close();
  });

  it('discards expired leases during rehydration', async () => {
    const store = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const now = Date.now();
    await store.recordLease({
      leaseId: 'lease-expired',
      secretKey: 'KEY_EXPIRED',
      expiresAt: now - 1000, // already expired
      signature: 'sig-exp',
      createdAt: now - 5000,
    });
    await store.close();

    const restoredStore = new EncryptedWalSentinelLeaseStore({
      walFilePath,
      encryptionKey,
    });

    const active = await restoredStore.rehydrate(now);
    expect(active.size).toBe(0);
    await restoredStore.close();
  });

  it('restores leases in ZavorthSentinelDaemon across sudden restarts', async () => {
    const socketPath = getDefaultSentinelSocketPath(`test-wal-${Date.now()}`);
    const authToken = 'auth-token-test-12345';

    // 1. First daemon instance starts, registers secret and issues lease
    const daemon1 = new ZavorthSentinelDaemon({
      socketPath,
      authToken,
      storageDir: tempDir,
    });
    await daemon1.start();
    daemon1.registerSecret('DATABASE_URL', 'postgres://admin:pass@localhost:5432/prod');

    const issued = daemon1.issueLease('DATABASE_URL', 30000);
    expect(issued.leaseId).toBeDefined();

    // 2. Simulate daemon crash / stop
    await daemon1.stop();

    // 3. New daemon instance starts with same storageDir (recovered after crash)
    const daemon2 = new ZavorthSentinelDaemon({
      socketPath,
      authToken,
      storageDir: tempDir,
    });
    await daemon2.start();

    // Master secrets in memory are reloaded, but active lease is preserved via WAL!
    daemon2.registerSecret('DATABASE_URL', 'postgres://admin:pass@localhost:5432/prod');

    // 4. Verify lease is still active in recovered daemon
    // Use private processMessage to test without opening raw socket
    const verifyRes = (daemon2 as unknown as { processMessage: (msg: unknown) => { ok: boolean; data: { valid: boolean } } }).processMessage({
      id: 'msg-1',
      token: authToken,
      action: 'verifyLease',
      payload: { leaseId: issued.leaseId },
    });
    expect(verifyRes.ok).toBe(true);
    expect(verifyRes.data.valid).toBe(true);

    // 5. Consume the recovered lease
    const resolveRes = (daemon2 as unknown as { processMessage: (msg: unknown) => { ok: boolean; data: { secret: string } } }).processMessage({
      id: 'msg-2',
      token: authToken,
      action: 'resolveSecretWithLease',
      payload: { leaseId: issued.leaseId, signature: issued.signature },
    });
    expect(resolveRes.ok).toBe(true);
    expect(resolveRes.data.secret).toBe('postgres://admin:pass@localhost:5432/prod');

    // 6. Verify single-use lease is now consumed
    const verifyAfter = (daemon2 as unknown as { processMessage: (msg: unknown) => { ok: boolean; data: { valid: boolean } } }).processMessage({
      id: 'msg-3',
      token: authToken,
      action: 'verifyLease',
      payload: { leaseId: issued.leaseId },
    });
    expect(verifyAfter.data.valid).toBe(false);

    await daemon2.stop();
  });
});
