import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigAuditLedger } from '../../src/shared/config/configAuditLedger.js';
import { configAuditHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigAudit.js';
import { configIsolationSetHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import { ConfigApprovalTokenStore } from '../../src/shared/config/configApprovalTokens.js';
import { ConfigSensitivityGate } from '../../src/shared/config/configSensitivity.js';
import { runConfig } from '../../src/presentation/cli/ZavorthCliBackupConfigNamespace.js';
import { sharedGovernanceMetrics, resetSharedGovernanceMetricsForTests } from '../../src/domain/observability/governanceMetrics.js';
import type { ZavorthActionHandlerInput } from '../../src/domain/execution/infrastructure/actions/ZavorthActionContracts.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeInput(root: string, args: Record<string, unknown> = {}): ZavorthActionHandlerInput {
  return {
    actionId: 'config.audit',
    operation: 'action.status',
    args,
    root,
    actorId: 'test-operator',
    sourceSurface: 'test',
  } as never;
}

describe('ConfigAuditLedger (tamper-evident hash chain)', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-caudit-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('chains entries and verifies intact', () => {
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    ledger.append({ eventType: 'config.set', field: 'trust.sandboxDefault', newValue: 'worktree', channel: 'conversation', origin: 'agent', actorId: 'agent-1' });
    ledger.append({ eventType: 'config.apply', field: 'trust.executionSandbox', newValue: 'container', channel: 'cli', origin: 'operator', actorId: 'operator' });
    const verification = ledger.verify();
    expect(verification.valid).toBe(true);
    expect(verification.entryCount).toBe(2);
    expect(verification.brokenAtSequence).toBeNull();
  });

  it('detects a modified entry', () => {
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    ledger.append({ eventType: 'config.set', field: 'a', newValue: '1', channel: 'cli', origin: 'operator' });
    ledger.append({ eventType: 'config.set', field: 'b', newValue: '2', channel: 'cli', origin: 'operator' });
    const ledgerPath = ledger.getLedgerPath();
    const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Array<Record<string, unknown>>;
    raw[0].newValue = 'tampered';
    fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2), 'utf8');
    const verification = ledger.verify();
    expect(verification.valid).toBe(false);
    expect(verification.brokenAtSequence).toBe(1);
    expect(verification.reason).toContain('modified');
  });

  it('detects a removed entry', () => {
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    ledger.append({ eventType: 'config.set', field: 'a', newValue: '1', channel: 'cli', origin: 'operator' });
    ledger.append({ eventType: 'config.set', field: 'b', newValue: '2', channel: 'cli', origin: 'operator' });
    ledger.append({ eventType: 'config.set', field: 'c', newValue: '3', channel: 'cli', origin: 'operator' });
    const ledgerPath = ledger.getLedgerPath();
    const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as unknown[];
    raw.splice(1, 1);
    fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2), 'utf8');
    const verification = ledger.verify();
    expect(verification.valid).toBe(false);
    expect(['Sequence gap or reorder', 'Hash chain breaks'].some((message) => verification.reason.includes(message))).toBe(true);
  });

  it('never stores secret values — redaction happens before hashing', () => {
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    ledger.append({
      eventType: 'config.set',
      field: 'secrets.apiKey',
      newValue: 'apiKey=sk_super_secret_value_1234567890_ABCDEF',
      channel: 'conversation',
      origin: 'agent',
      actorId: 'agent-1',
      reason: 'operator said: use apiKey=sk_super_secret_value_1234567890_ABCDEF',
    });
    const raw = fs.readFileSync(ledger.getLedgerPath(), 'utf8');
    expect(raw).not.toContain('sk_super_secret_value_1234567890');
    expect(raw).toContain('[redacted-secret]');
  });
});

describe('config writes land in the ledger + metrics', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-caudit-wire-');
    resetSharedGovernanceMetricsForTests();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    resetSharedGovernanceMetricsForTests();
  });

  it('configIsolationSetHandler records an apply entry with channel/origin', async () => {
    await configIsolationSetHandler({
      actionId: 'config.isolation.set',
      operation: 'action.apply',
      args: { scope: 'workspace', mode: 'worktree' },
      root,
      actorId: 'conversation-agent',
      sourceSurface: 'conversation',
    } as never);
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    const verification = ledger.verify();
    expect(verification.valid).toBe(true);
    expect(verification.entryCount).toBeGreaterThanOrEqual(1);
    const entries = ledger.tail(5);
    expect(entries.some((entry) => entry.eventType === 'config.apply' && entry.channel === 'conversation' && entry.origin === 'agent')).toBe(true);
    const metrics = sharedGovernanceMetrics().snapshot();
    expect(metrics.configWrites.total).toBeGreaterThanOrEqual(1);
    expect(metrics.configWrites.byChannel.conversation).toBeGreaterThanOrEqual(1);
  });

  it('CLI unlock and token consumption are audited', async () => {
    await runConfig(root, ['unlock', '--field', 'governance.audit.enabled', '--ttl', '10m']);
    const tokens = new ConfigApprovalTokenStore({ projectRoot: root });
    const issued = tokens.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });
    tokens.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', consumedBy: 'operator-dashboard' });
    const ledger = new ConfigAuditLedger({ projectRoot: root });
    const events = ledger.tail(20).map((entry) => entry.eventType);
    expect(events).toContain('config.concession.granted');
    expect(events).toContain('config.approval.issued');
    expect(events).toContain('config.approval.consumed');
    expect(ledger.verify().valid).toBe(true);
  });
});

describe('config.audit action', () => {
  it('verifies the chain and lists recent entries', async () => {
    const root = makeTempRoot('zavorth-caudit-action-');
    try {
      const ledger = new ConfigAuditLedger({ projectRoot: root });
      ledger.append({ eventType: 'config.set', field: 'trust.sandboxDefault', newValue: 'worktree', channel: 'conversation', origin: 'agent', actorId: 'agent' });
      const outcome = await configAuditHandler(makeInput(root, { limit: 10 }));
      expect(outcome.status).toBe('ok');
      expect(outcome.summary).toContain('intact');
      expect(outcome.lines.join(' ')).toContain('config.set');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports tamper instead of hiding it', async () => {
    const root = makeTempRoot('zavorth-caudit-tamper-');
    try {
      const ledger = new ConfigAuditLedger({ projectRoot: root });
      ledger.append({ eventType: 'config.set', field: 'x', newValue: '1', channel: 'cli', origin: 'operator' });
      const ledgerPath = ledger.getLedgerPath();
      const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Array<Record<string, unknown>>;
      raw[0].newValue = 'evil';
      fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2), 'utf8');
      const outcome = await configAuditHandler(makeInput(root, {}));
      expect(outcome.status).toBe('blocked');
      expect(outcome.summary).toContain('TAMPER DETECTED');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('gate concessions integrate: grant → audit entry exists', () => {
    const root = makeTempRoot('zavorth-caudit-grant-');
    try {
      const gate = new ConfigSensitivityGate({ projectRoot: root });
      gate.grantConcession({ field: 'trust.approvalMode', ttlMs: 60_000, grantedBy: 'cli-test' });
      const ledger = new ConfigAuditLedger({ projectRoot: root });
      expect(ledger.verify().valid).toBe(true);
      expect(ledger.tail(5).some((entry) => entry.eventType === 'config.concession.granted')).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
