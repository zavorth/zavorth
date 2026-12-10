import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { registerCanonicalDecisionAndTelemetryServices } from '../../src/bootstrap/decisionAndTelemetryComposition.js';
import { SqliteDecisionStore } from '../../src/domain/decisions/infrastructure/SqliteDecisionStore.js';
import { DecisionEventBus } from '../../src/domain/decisions/infrastructure/DecisionEventBus.js';
import { DecisionService } from '../../src/domain/decisions/application/DecisionService.js';
import { ValueHubApprovalIntegrationService } from '../../src/domain/value-hub/chat/ValueHubApprovalIntegrationService.js';
import { TelemetryLedgerService } from '../../src/domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { DesktopBillingBridgeService } from '../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopBillingBridgeService.js';

describe('Onda F1: Canonical DecisionService & Telemetry Ledger Unification', () => {
  const tempDirs: string[] = [];
  const openStores: SqliteDecisionStore[] = [];

  afterEach(async () => {
    for (const store of openStores.splice(0)) {
      try {
        store.close();
      } catch {
        // Already closed
      }
    }
    await ServiceRegistry.disposeAll();
    ServiceRegistry.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registers canonical DecisionService, SqliteDecisionStore, TelemetryLedger, BillingBridge, and ValueHub in ServiceRegistry', { timeout: 15000 }, () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f1-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'decisions.sqlite');

    registerCanonicalDecisionAndTelemetryServices({ decisionDbPath: dbPath });

    expect(ServiceRegistry.has(ServiceTokens.DecisionStore)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.DecisionService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.TelemetryLedgerService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.ZavorthTelemetryLedgerService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.DesktopBillingBridgeService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.ValueHubApprovalIntegrationService)).toBe(true);
  });

  it('persists decisions across SqliteDecisionStore restarts', { timeout: 15000 }, () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f1-persist-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'decisions.sqlite');

    const store1 = new SqliteDecisionStore(dbPath);
    openStores.push(store1);
    const service1 = new DecisionService({
      store: store1,
      eventBus: new DecisionEventBus(store1),
    });

    const created = service1.createAndPublish(
      { orgId: 'org-1' as never, userId: 'user-1' as never, orgRole: 'owner' },
      {
        conversationId: 'conv-1' as never,
        purpose: 'approval',
        optionSource: 'constrained',
        title: 'Run build check',
        description: 'Execute typecheck',
        questions: [
          {
            id: 'q1',
            question: 'Approve build check?',
            isMultiSelect: false,
            options: [
              { id: 'approve', label: 'Approve' },
              { id: 'reject', label: 'Reject' },
            ],
            allowWriteIn: false,
          },
        ],
        requestedBy: 'agent-1',
      },
    );
    store1.close();

    const store2 = new SqliteDecisionStore(dbPath);
    openStores.push(store2);
    const reloaded = store2.getRequest('org-1' as never, created.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.title).toBe('Run build check');
    expect(reloaded?.state).toBe('pending');
    store2.close();
  });

  it('routes ValueHub interactive approvals into the canonical DecisionService', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f1-valuehub-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'decisions.sqlite');
    const store = new SqliteDecisionStore(dbPath);
    openStores.push(store);
    const decisionService = new DecisionService({
      store,
      eventBus: new DecisionEventBus(store),
    });
    const valueHub = new ValueHubApprovalIntegrationService({ decisionService });

    const routing = await valueHub.evaluateAndRoute(
      {
        actionKind: 'pix',
        amount: 250,
        currency: 'BRL',
        recipient: 'pix@example.com',
        description: 'Vendor invoice',
        metadata: { orgId: 'org-1', conversationId: 'conv-vh' },
      },
      {
        id: 'bucket-ops',
        name: 'Ops',
        allowances: {
          monthlyLimit: 5000,
          maxPerTransaction: 500,
          autoApprovalThreshold: 50,
          currency: 'BRL',
        },
      },
    );

    expect(routing.status).toBe('approval_required');
    expect(routing.envelope?.approvalId).toBeTruthy();
    const persisted = store.getRequest('org-1' as never, routing.envelope!.approvalId);
    expect(persisted).not.toBeNull();
    expect(persisted?.purpose).toBe('transaction');
    store.close();
  });

  it('exposes consolidated telemetry metrics through DesktopBillingBridgeService', async () => {
    const rawDb = new DatabaseSync(':memory:');
    const ledger = new TelemetryLedgerService({ rawDb: rawDb as never });
    await ledger.initialize();
    const bridge = new DesktopBillingBridgeService(undefined, ledger);
    const analytics = await bridge.getConsolidatedAnalytics(7);

    expect(analytics.days).toBe(7);
    expect(analytics.consolidated).toBeDefined();
    expect(typeof analytics.consolidated?.totalTokens).toBe('number');
    rawDb.close();
  });
});
