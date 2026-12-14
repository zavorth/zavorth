import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openUnifiedSqliteConnection } from '../../../src/shared/persistence/ISqliteConnection.js';
import {
  backupSqliteFileIfExists,
  rollbackDomainSqliteMigration,
} from '../../../src/shared/persistence/DomainSqliteMigrator.js';
import {
  DECISION_STORE_MIGRATIONS,
  SqliteDecisionStore,
} from '../../../src/domain/decisions/infrastructure/SqliteDecisionStore.js';
import {
  SqliteValueHubStore,
  VALUE_HUB_STORE_MIGRATIONS,
} from '../../../src/domain/value-hub/infrastructure/SqliteValueHubStore.js';
import { GovernanceSurfaceStateStore } from '../../../src/domain/governance/infrastructure/approvals/GovernanceSurfaceStateStore.js';
import { PermissionHarnessApproval } from '../../../src/domain/agent-control/harness-reflection/infrastructure/PermissionHarnessApproval.js';
import { resolveApprovalTransportKind } from '../../../src/domain/governance/infrastructure/approvals/ApprovalTransportCapability.js';

describe('UnifiedSqliteSpine (Phase 1A)', () => {
  it('shares one better-sqlite3 connection across decisions and value_hub with PRAGMA foreign_keys = ON and zero user_version collision', () => {
    const conn = openUnifiedSqliteConnection(':memory:');
    try {
      const fk = conn.pragma('foreign_keys', { simple: true });
      expect(fk).toBe(1);

      const decisionStore = new SqliteDecisionStore(conn);
      const valueHubStore = new SqliteValueHubStore(conn);

      expect(decisionStore).toBeDefined();
      expect(valueHubStore.listBuckets().length).toBeGreaterThanOrEqual(1);

      const tables = (
        conn
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC")
          .all() as Array<{ name: string }>
      ).map((r) => r.name);

      expect(tables).toContain('schema_migrations');
      expect(tables).toContain('decision_requests');
      expect(tables).toContain('value_hub_buckets');
      expect(tables).toContain('value_hub_monthly_spend_ledger');
      expect(tables).toContain('value_hub_rail_grants');
      expect(tables).toContain('value_hub_pending_intents');

      const rolledBack = rollbackDomainSqliteMigration(conn, 'value_hub', VALUE_HUB_STORE_MIGRATIONS, 1);
      expect(rolledBack).toEqual([2]);

      const rolledBackDecisions = rollbackDomainSqliteMigration(conn, 'decisions', DECISION_STORE_MIGRATIONS, 0);
      expect(rolledBackDecisions).toEqual([1]);
    } finally {
      conn.close();
    }
  });

  it('creates timestamped backups before migrating on-disk SQLite files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite-bak-'));
    try {
      const dbPath = path.join(tmpDir, 'state.db');
      fs.writeFileSync(dbPath, 'placeholder', 'utf8');
      const backupPath = backupSqliteFileIfExists(dbPath);
      expect(backupPath).not.toBeNull();
      expect(fs.existsSync(backupPath!)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migrates legacy standing-grants and allowances JSON into GovernanceSurfaceStateStore', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gov-state-'));
    try {
      const legacyGrants = path.join(tmpDir, 'standing-grants.json');
      const legacyAllowances = path.join(tmpDir, 'conversation-allowances.json');
      fs.writeFileSync(legacyGrants, JSON.stringify([{ id: 'g-1', scope: 'session' }]), 'utf8');
      fs.writeFileSync(legacyAllowances, JSON.stringify({ conv1: ['read'] }), 'utf8');

      const store = new GovernanceSurfaceStateStore(path.join(tmpDir, 'gov.db'));
      try {
        expect(store.getStandingGrants(legacyGrants)).toEqual([{ id: 'g-1', scope: 'session' }]);
        expect(store.getAllowances(legacyAllowances)).toEqual({ conv1: ['read'] });

        store.setStandingGrants([{ id: 'g-2', scope: 'always' }]);
        expect(store.getStandingGrants(legacyGrants)).toEqual([{ id: 'g-2', scope: 'always' }]);
      } finally {
        store.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails fast in < 50ms under headless_none approval transport', async () => {
    expect(resolveApprovalTransportKind({ headless: true })).toBe('headless_none');
    expect(resolveApprovalTransportKind({ surface: 'desktop' })).toBe('interactive_push');
    expect(resolveApprovalTransportKind({ surface: 'telegram' })).toBe('async_channel');

    const createRequest = jest.fn();
    const approval = new PermissionHarnessApproval({
      createRequest,
      getRequest: async () => ({ status: 'pending' }),
      timeoutMs: 300_000,
      transportKind: 'headless_none',
    });

    const started = Date.now();
    const outcome = await approval.requestBudgetApproval({
      component: { kind: 'tool', id: 'shell_exec' },
      caseSummary: 'headless cron run',
      reason: 'budget check',
    });
    const elapsedMs = Date.now() - started;

    expect(outcome).toBe('denied');
    expect(elapsedMs).toBeLessThan(50);
    expect(createRequest).not.toHaveBeenCalled();
  });
});
