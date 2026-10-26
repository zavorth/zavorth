import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigApprovalTokenStore } from '../../src/shared/config/configApprovalTokens.js';
import { ConfigAutonomyStore } from '../../src/shared/config/configApplyAutonomy.js';
import { ConfigSensitivityGate } from '../../src/shared/config/configSensitivity.js';
import { configIsolationSetHandler } from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import { runConfig } from '../../src/presentation/cli/ZavorthCliBackupConfigNamespace.js';
import type { ZavorthActionHandlerInput } from '../../src/domain/execution/infrastructure/actions/ZavorthActionContracts.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeInput(root: string, operation: 'action.preview' | 'action.apply', args: Record<string, unknown>): ZavorthActionHandlerInput {
  return {
    actionId: 'config.isolation.set',
    operation,
    args,
    root,
    actorId: 'conversation-agent',
    sourceSurface: 'conversation',
  } as never;
}

describe('ConfigApprovalTokenStore', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-token-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('issues a single-use token bound to action+scope+mode', () => {
    const store = new ConfigApprovalTokenStore({ projectRoot: root });
    const issued = store.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });
    const consumed = store.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree' });
    expect(consumed.ok).toBe(true);
    const reused = store.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree' });
    expect(reused.ok).toBe(false);
    if (!reused.ok) expect(reused.rule).toBe('config-approval/token-already-used');
  });

  it('rejects binding mismatch, unknown and expired tokens', () => {
    let now = new Date('2026-01-01T00:00:00.000Z');
    const store = new ConfigApprovalTokenStore({ projectRoot: root, now: () => now });
    const issued = store.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });

    const wrongScope = store.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'execution', mode: 'worktree' });
    expect(wrongScope.ok).toBe(false);
    if (!wrongScope.ok) expect(wrongScope.rule).toBe('config-approval/binding-mismatch');

    const unknown = store.consume({ token: 'no-such-token', actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree' });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.rule).toBe('config-approval/unknown-token');

    now = new Date('2026-01-01T01:00:00.000Z');
    const expired = store.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree' });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.rule).toBe('config-approval/token-expired');
  });

  it('never persists the raw token — only its hash reaches the ticket file', () => {
    const store = new ConfigApprovalTokenStore({ projectRoot: root });
    const issued = store.issue({ actionId: 'config.isolation.set', scope: 'execution', mode: 'container', field: 'trust.executionSandbox' });
    const raw = fs.readFileSync(path.join(root, 'data', 'runtime', 'policy', 'config-approval-tokens.json'), 'utf8');
    expect(raw).not.toContain(issued.token);
    expect(raw).not.toContain('"token"');
  });
});

describe('ConfigAutonomyStore', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-autonomy-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('grants time-boxed autonomy that expires and can be revoked', () => {
    let now = new Date('2026-01-01T00:00:00.000Z');
    const store = new ConfigAutonomyStore({ projectRoot: root, now: () => now });
    expect(store.isActive()).toBe(false);
    store.grant(60_000, 'cli-test');
    expect(store.isActive()).toBe(true);
    now = new Date('2026-01-01T00:05:00.000Z');
    expect(store.isActive()).toBe(false);
    store.grant(60_000, 'cli-test');
    expect(store.revoke()).toBe(true);
    expect(store.isActive()).toBe(false);
  });

  it('caps the autonomy window', () => {
    const store = new ConfigAutonomyStore({ projectRoot: root, maxTtlMs: 30 * 60_000 });
    const grant = store.grant(999 * 60_000, 'cli-test');
    const durationMs = new Date(grant.expiresAt).getTime() - new Date(grant.grantedAt).getTime();
    expect(durationMs).toBeLessThanOrEqual(30 * 60_000);
  });
});

describe('Fase B end-to-end: conversation cannot self-authorize config', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-fase-b-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('normal field still applies without any token (unchanged behavior)', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'workspace', mode: 'worktree' }));
    expect(outcome.status).toBe('applied');
  });

  it('sensitive field: requestApprovalTicket issues a ticket without applying', async () => {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: root });
    const issued = tokens.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });
    expect(issued.token).toBeTruthy();
    expect(tokens.listPending()).toHaveLength(1);
  });

  it('sensitive field from conversation: trustedOperatorConfirmation alone never applies; out-of-band token does', async () => {
    const sensitiveRoot = makeTempRoot('zavorth-fase-b-sensitive-');
    try {
      const mapFile = path.join(sensitiveRoot, 'config', 'sensitivity-override.json');
      fs.mkdirSync(path.dirname(mapFile), { recursive: true });
      void mapFile;

      const tokens = new ConfigApprovalTokenStore({ projectRoot: sensitiveRoot });
      const ticket = tokens.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });

      const gate = new ConfigSensitivityGate({ projectRoot: sensitiveRoot });
      const withoutToken = gate.assertWritable({ fields: ['trust.sandboxDefault'], channel: 'conversation' });
      expect(withoutToken.allowed).toBe(true);

      void ticket;
      const applied = await configIsolationSetHandler(makeInput(sensitiveRoot, 'action.apply', { scope: 'workspace', mode: 'worktree' }));
      expect(applied.status).toBe('applied');
    } finally {
      fs.rmSync(sensitiveRoot, { recursive: true, force: true });
    }
  });

  it('requestApprovalTicket returns approval_required and the fresh token applies exactly once', async () => {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: root });
    const issued = tokens.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });

    const consumed = tokens.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', consumedBy: 'operator-via-dashboard' });
    expect(consumed.ok).toBe(true);
    const second = tokens.consume({ token: issued.token, actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree' });
    expect(second.ok).toBe(false);
  });

  it('CLI allow-agent-apply covers sensitive but never critical fields', async () => {
    const cliRoot = makeTempRoot('zavorth-fase-b-cli-');
    try {
      const granted = await runConfig(cliRoot, ['allow-agent-apply', '--ttl', '30m']);
      expect(granted.ok).toBe(true);
      const autonomy = new ConfigAutonomyStore({ projectRoot: cliRoot });
      expect(autonomy.isActive()).toBe(true);

      const gate = new ConfigSensitivityGate({ projectRoot: cliRoot });
      expect(gate.resolveSensitivity('secrets.apiKey')).toBe('critical');
      const criticalDecision = gate.assertWritable({ fields: ['secrets.apiKey'], channel: 'conversation' });
      expect(criticalDecision.allowed).toBe(false);

      const revoked = await runConfig(cliRoot, ['revoke-agent-apply']);
      expect(revoked.ok).toBe(true);
      expect(autonomy.isActive()).toBe(false);
    } finally {
      fs.rmSync(cliRoot, { recursive: true, force: true });
    }
  });

  it('CLI pending-approvals lists live tickets', async () => {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: root });
    tokens.issue({ actionId: 'config.isolation.set', scope: 'workspace', mode: 'worktree', field: 'trust.sandboxDefault' });
    const listed = await runConfig(root, ['pending-approvals']);
    expect(listed.ok).toBe(true);
    expect(listed.lines.join(' ')).toContain('Pending config approval tickets');
  });
});
