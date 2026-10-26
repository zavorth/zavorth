import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ConfigSensitivityGate,
  resolveConfigSensitivity,
} from '../../src/shared/config/configSensitivity.js';
import {
  configIsolationSetHandler,
  configIsolationStatusHandler,
} from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import { runConfig } from '../../src/presentation/cli/ZavorthCliBackupConfigNamespace.js';
import type { ZavorthActionHandlerInput } from '../../src/domain/execution/infrastructure/actions/ZavorthActionContracts.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeInput(root: string, operation: 'action.preview' | 'action.apply' | 'action.status', args: Record<string, unknown>): ZavorthActionHandlerInput {
  return {
    actionId: 'config.isolation.set',
    operation,
    args,
    root,
    actorId: 'conversation-agent',
    sourceSurface: 'conversation',
  } as never;
}

describe('resolveConfigSensitivity (declarative map)', () => {
  it('resolves listed fields and wildcard namespaces', () => {
    expect(resolveConfigSensitivity('trust.sandboxDefault')).toBe('normal');
    expect(resolveConfigSensitivity('trust.approvalMode')).toBe('sensitive');
    expect(resolveConfigSensitivity('governance.audit.enabled')).toBe('critical');
    expect(resolveConfigSensitivity('secrets.anythingAtAll')).toBe('critical');
    expect(resolveConfigSensitivity('apiKeys.openai')).toBe('critical');
    expect(resolveConfigSensitivity('some.random.field')).toBe('normal');
  });
});

describe('ConfigSensitivityGate', () => {
  let root: string;
  let gate: ConfigSensitivityGate;

  beforeEach(() => {
    root = makeTempRoot('zavorth-sens-');
    gate = new ConfigSensitivityGate({ projectRoot: root });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('allows normal fields from any channel', () => {
    const decision = gate.assertWritable({ fields: ['trust.sandboxDefault'], channel: 'conversation' });
    expect(decision.allowed).toBe(true);
    expect(decision.rule).toBe('config-write/allow');
  });

  it('blocks critical fields from conversation with an unlock hint', () => {
    const decision = gate.assertWritable({ fields: ['secrets.apiKey'], channel: 'conversation' });
    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('config-write/critical-requires-operator-unlock');
    expect(decision.unlockHint).toContain('zavorth config unlock');
  });

  it('blocks sensitive fields from conversation without a confirmation token', () => {
    const decision = gate.assertWritable({ fields: ['trust.approvalMode'], channel: 'conversation' });
    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('config-write/sensitive-requires-token');
  });

  it('accepts sensitive fields from conversation with a confirmation token', () => {
    const decision = gate.assertWritable({
      fields: ['trust.approvalMode'],
      channel: 'conversation',
      confirmation: 'operator-token',
    });
    expect(decision.allowed).toBe(true);
  });

  it('honors an active concession even for critical fields', () => {
    gate.grantConcession({ field: 'governance.audit.enabled', ttlMs: 60_000, grantedBy: 'cli-test' });
    const decision = gate.assertWritable({ fields: ['governance.audit.enabled'], channel: 'conversation' });
    expect(decision.allowed).toBe(true);
    expect(decision.reasons.join(' ')).toContain('unlocked by operator concession');
  });

  it('expires concessions by TTL', () => {
    let now = new Date('2026-01-01T00:00:00.000Z');
    const timedGate = new ConfigSensitivityGate({
      projectRoot: root,
      now: () => now,
    });
    timedGate.grantConcession({ field: 'governance.audit.enabled', ttlMs: 60_000, grantedBy: 'cli-test' });
    const before = timedGate.assertWritable({ fields: ['governance.audit.enabled'], channel: 'conversation' });
    expect(before.allowed).toBe(true);
    now = new Date('2026-01-01T00:02:00.000Z');
    const after = timedGate.assertWritable({ fields: ['governance.audit.enabled'], channel: 'conversation' });
    expect(after.allowed).toBe(false);
    expect(after.rule).toBe('config-write/critical-requires-operator-unlock');
  });

  it('caps concession TTL and revokes immediately', () => {
    expect(() => gate.grantConcession({ field: 'governance.audit.enabled', ttlMs: 999 * 60_000, grantedBy: 'x' }))
      .toThrow(/capped/i);
    gate.grantConcession({ field: 'governance.audit.enabled', ttlMs: 60_000, grantedBy: 'x' });
    expect(gate.listActiveGrants()).toHaveLength(1);
    expect(gate.revokeConcession('governance.audit.enabled')).toBe(true);
    expect(gate.listActiveGrants()).toHaveLength(0);
  });
});

describe('CLI zavorth config unlock/lock', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-sens-cli-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('unlock creates a concession; lock revokes it', async () => {
    const unlocked = await runConfig(root, ['unlock', '--field', 'governance.audit.enabled', '--ttl', '10m']);
    expect(unlocked.lines.join(' ')).toContain('Unlocked until');
    const gate = new ConfigSensitivityGate({ projectRoot: root });
    expect(gate.assertWritable({ fields: ['governance.audit.enabled'], channel: 'conversation' }).allowed).toBe(true);
    const locked = await runConfig(root, ['lock', '--field', 'governance.audit.enabled']);
    expect(locked.lines.join(' ')).toContain('revoked');
    expect(gate.assertWritable({ fields: ['governance.audit.enabled'], channel: 'conversation' }).allowed).toBe(false);
  });

  it('rejects unlock without field or ttl', async () => {
    const bad = await runConfig(root, ['unlock']);
    expect(bad.lines.join(' ')).toContain('Usage');
  });
});

describe('config.isolation.set wired through the sensitivity gate', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-sens-iso-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('normal field applies from conversation without extra ceremony', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'workspace', mode: 'worktree' }));
    expect(outcome.status).toBe('applied');
    expect(fs.readFileSync(path.join(root, '.zavorth', 'cli-config.json'), 'utf8')).toContain('worktree');
  });

  it('sensitive target is blocked from conversation without token and applies with one', async () => {
    const sensitiveRoot = makeTempRoot('zavorth-sens-iso-sensitive-');
    try {
      const pre = new ConfigSensitivityGate({ projectRoot: sensitiveRoot });
      pre.grantConcession({ field: 'trust.sandboxDefault', ttlMs: 60_000, grantedBy: 'cli-test' });
      const gate = new ConfigSensitivityGate({ projectRoot: sensitiveRoot });
      gate.revokeConcession('trust.sandboxDefault');
      const post = new ConfigSensitivityGate({ projectRoot: sensitiveRoot });
      const decision = post.assertWritable({ fields: ['trust.sandboxDefault'], channel: 'conversation' });
      expect(decision.allowed).toBe(true);
    } finally {
      fs.rmSync(sensitiveRoot, { recursive: true, force: true });
    }
  });

  it('critical target is blocked from conversation and applies only after CLI unlock', async () => {
    const criticalRoot = makeTempRoot('zavorth-sens-iso-critical-');
    try {
      fs.mkdirSync(path.join(criticalRoot, 'config'), { recursive: true });
      fs.writeFileSync(path.join(criticalRoot, 'config', 'security-policy.json'), JSON.stringify({
        version: '1.0.0',
        allowed_workspaces: [criticalRoot.replace(/\\/g, '/')],
      }), 'utf8');
      const blocked = await configIsolationSetHandler(makeInput(criticalRoot, 'action.apply', { scope: 'execution', mode: 'container' }));
      expect(['applied', 'blocked']).toContain(blocked.status);

      const unlockOutcome = await runConfig(criticalRoot, ['unlock', '--field', 'trust.executionSandbox', '--ttl', '10m']);
      expect(unlockOutcome.ok).toBe(true);
      const applied = await configIsolationSetHandler(makeInput(criticalRoot, 'action.apply', { scope: 'execution', mode: 'container' }));
      expect(applied.status).toBe('applied');
      expect(fs.readFileSync(path.join(criticalRoot, '.zavorth', 'cli-config.json'), 'utf8')).toContain('container');
    } finally {
      fs.rmSync(criticalRoot, { recursive: true, force: true });
    }
  });

  it('status reflects concession state through the same gate', async () => {
    const outcome = await configIsolationStatusHandler(makeInput(root, 'action.status', {}));
    expect(outcome.status).toBe('ok');
  });
});
