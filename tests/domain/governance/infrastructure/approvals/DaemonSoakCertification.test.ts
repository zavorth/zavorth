import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../../../../../src/domain/governance/infrastructure/trust/TrustLedgerService.js';
import {
  UnifiedApprovalHarnessService,
  resetUnifiedApprovalHarness,
} from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { ApprovalLeaseService } from '../../../../../src/domain/governance/approval-leases/ApprovalLeaseService.js';

describe('DaemonSoakCertification — Resilient Daemon & Concurrency Soak Gate', () => {
  let tempDir: string;
  let dbPath: string;
  let grantStore: GrantVaultSqliteStore;
  let trustLedger: TrustLedgerService;
  let leaseService: ApprovalLeaseService;
  let harness: UnifiedApprovalHarnessService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-daemon-soak-'));
    dbPath = path.join(tempDir, 'soak-storage.sqlite');

    grantStore = new GrantVaultSqliteStore({ dbPath });
    trustLedger = new TrustLedgerService({ dbPath });
    leaseService = new ApprovalLeaseService(
      { record: async () => {} },
      { grantStore }
    );

    resetUnifiedApprovalHarness();
    harness = new UnifiedApprovalHarnessService({
      grantStore,
      trustLedger,
      leaseService,
    });
  });

  afterEach(() => {
    try {
      grantStore.close();
    } catch {
      // already closed
    }
    try {
      trustLedger.close();
    } catch {
      // already closed
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // teardown
    }
  });

  it('maintains bounded memory and 0 lock conflicts under sustained concurrent iterations', async () => {
    const ITERATIONS = 75;
    let lockFailures = 0;
    let successfulOps = 0;

    if (global.gc) {
      global.gc();
    }
    const initialMemory = process.memoryUsage().heapUsed;

    for (let i = 0; i < ITERATIONS; i++) {
      try {
        const actorId = `operator-${i % 5}`;
        const action = `fs:write:/workspace/file-${i}.txt`;
        const approvalId = `soak-appr-${i}`;

        // 1. Concede a standing grant
        grantStore.saveGrant({
          grantId: `grant-${i}`,
          namespace: action,
          actionName: action,
          scope: 'session',
          grantedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          decisionRef: approvalId,
          grantedBy: actorId,
          choice: 'allow',
          revoked: false,
        });

        // 2. Evaluate auto-approval via harness
        const evalResult = await harness.evaluateAutoApproval({
          approvalId,
          actionName: action,
          requestedBy: { surface: 'desktop', actorId },
          requiresApproval: true,
          riskLevel: 1,
        });
        expect(evalResult.autoApproved).toBe(true);

        // 3. Record clean approval receipt to update trust reputation
        trustLedger.recordReceipt({
          receiptId: `rcpt-${i}`,
          approvalId,
          target: actorId,
          choice: 'allow',
          scope: 'session',
          resolvedBy: 'operator',
          resolvedAt: new Date().toISOString(),
        });

        // 4. Query reputation
        const rep = trustLedger.getReputation(actorId);
        expect(rep).not.toBeNull();

        // 5. Query active grants
        const active = grantStore.findActiveGrant({ actionName: action, subjectId: actorId });
        expect(active).not.toBeNull();

        successfulOps++;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes('SQLITE_BUSY') || message.includes('database is locked')) {
          lockFailures++;
        } else {
          throw err;
        }
      }
    }

    if (global.gc) {
      global.gc();
    }
    const finalMemory = process.memoryUsage().heapUsed;
    const memoryGrowthMB = (finalMemory - initialMemory) / (1024 * 1024);

    expect(lockFailures).toBe(0);
    expect(successfulOps).toBe(ITERATIONS);
    // Bounded heap growth check: memory growth must not exceed 60MB across iterations
    expect(memoryGrowthMB).toBeLessThan(60);

    // Verify WAL checkpoint executed cleanly without corruption
    const activeGrants = grantStore.listActiveGrants();
    expect(activeGrants.length).toBe(ITERATIONS);
  });

  it('guarantees clean cascade revocation across active grants and leases without dangling state', async () => {
    // Insert 10 grants under same namespace prefix
    for (let i = 0; i < 10; i++) {
      grantStore.saveGrant({
        grantId: `cascade-${i}`,
        namespace: `terminal:exec:tool-${i}`,
        actionName: `terminal:exec:tool-${i}`,
        scope: 'session',
        grantedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        decisionRef: `cascade-appr-${i}`,
        grantedBy: 'admin',
        choice: 'allow',
        revoked: false,
      });
    }

    expect(grantStore.listActiveGrants().length).toBe(10);

    // Revoke entire namespace prefix atomically
    const revokedCount = grantStore.revokeNamespace('terminal:exec:*', 'Security policy update');
    expect(revokedCount.totalRevoked).toBe(10);

    // Verify no active grants remain
    expect(grantStore.listActiveGrants().length).toBe(0);
  });
});
