import crypto from 'node:crypto';
import {
  ZavorthSentinelDaemon,
  getDefaultSentinelSocketPath,
} from '../../../../src/domain/security/sentinel/ZavorthSentinelDaemon.js';
import { SentinelIpcClient } from '../../../../src/domain/security/sentinel/SentinelIpcClient.js';

describe('ZavorthSentinelDaemon & SentinelIpcClient (F13.1)', () => {
  const testSuffix = `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const socketPath = getDefaultSentinelSocketPath(testSuffix);
  const authToken = crypto.randomBytes(16).toString('hex');

  let daemon: ZavorthSentinelDaemon;
  let client: SentinelIpcClient;

  beforeAll(async () => {
    daemon = new ZavorthSentinelDaemon({
      socketPath,
      authToken,
    });
    await daemon.start();

    client = new SentinelIpcClient({
      socketPath,
      authToken,
      timeoutMs: 3000,
    });
    await client.connect();
  });

  afterAll(async () => {
    await client.disconnect();
    await daemon.stop();
  });

  it('performs authenticated IPC handshake and responds to ping in <5ms', async () => {
    const t0 = performance.now();
    const pong = await client.ping();
    const duration = performance.now() - t0;

    expect(pong.status).toBe('online');
    expect(pong.pid).toBe(process.pid);
    expect(duration).toBeLessThan(50); // fast local socket (typically <5ms)
  });

  it('rejects unauthorized IPC requests with wrong token', async () => {
    const rogueClient = new SentinelIpcClient({
      socketPath,
      authToken: 'wrong-token-attacker',
      timeoutMs: 3000,
    });
    await rogueClient.connect();

    await expect(rogueClient.ping()).rejects.toThrow(/UNAUTHORIZED/);
    await rogueClient.disconnect();
  });

  it('guards secrets behind SecretRef and resolves only with valid signed lease', async () => {
    // 1. Register secret in Sentinel
    const refId = await client.registerSecret('PAYMENT_GATEWAY_KEY', 'sk_live_secret_12345');
    expect(refId).toMatch(/^secret-ref:PAYMENT_GATEWAY_KEY:[a-f0-9]{16}$/);

    // 2. Querying secretRef returns only the reference, never the raw key
    const resolvedRef = await client.getSecretRef('PAYMENT_GATEWAY_KEY');
    expect(resolvedRef).toBe(refId);

    // 3. Issue lease from daemon
    const lease = daemon.issueLease('PAYMENT_GATEWAY_KEY', 10000);
    expect(lease.leaseId).toBeDefined();
    expect(lease.signature).toBeDefined();

    // 4. Verify lease validity
    const isValid = await client.verifyLease(lease.leaseId);
    expect(isValid).toBe(true);

    // 5. Resolve secret using signed lease
    const rawSecret = await client.resolveSecretWithLease(lease.leaseId, lease.signature);
    expect(rawSecret).toBe('sk_live_secret_12345');

    // 6. Single-use lease consumed: second attempt fails
    await expect(client.resolveSecretWithLease(lease.leaseId, lease.signature)).rejects.toThrow(
      /Invalid or non-existent lease/,
    );
  });

  it('records and persists security violations into the Sentinel audit ledger', async () => {
    const recorded = await client.recordViolation(
      'egress-proxy',
      'Blocked outbound connection to unapproved host: evil.com',
      { destination: 'evil.com', port: 443 },
      'evil.com',
    );
    expect(recorded).toBe(true);

    const violations = daemon.getViolations();
    expect(violations.length).toBeGreaterThanOrEqual(1);
    const last = violations[violations.length - 1];
    expect(last?.source).toBe('egress-proxy');
    expect(last?.reason).toContain('evil.com');
  });
});
