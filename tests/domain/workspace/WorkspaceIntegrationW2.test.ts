/**
 * WorkspaceIntegrationW2 tests — validates the injection of WorkspaceBinding
 * into the existing guardians (Fase W2):
 *
 * - WorkspaceFsPolicy: session-aware resolution through the canonical
 *   containment (ephemeral structurally blocked, unbound fail-closed with no
 *   process.cwd() fallback, escapes carrying HITL payloads).
 * - WorkspacePathGuard (MCP): unified canonical blocklist (same rules as the
 *   local FS tools) with legacy message compatibility.
 * - WorkspaceMcpSessionRoots: multi-workspace root resolution per session.
 * - WorkspaceCommandRunTool + WorkspaceCommandSessionGate: command admission
 *   wired to the real AgentActionBarrier (HITL approve/reject flows).
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { WorkspaceRegistry, boundBinding, ephemeralBinding } from '../../../src/domain/workspace/index.js';
import { WorkspaceFsPolicy } from '../../../src/domain/ecosystem/tools/workspace/WorkspaceFsPolicy.js';
import type { WorkspaceCommandApprovalService } from '../../../src/domain/governance/infrastructure/approvals/WorkspaceCommandApprovalService.js';
import {
  WorkspaceCommandSessionGate,
  WorkspaceCommandBarrierAdmitter,
} from '../../../src/domain/ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';
import { WorkspaceCommandRunTool } from '../../../src/domain/ecosystem/tools/workspace/WorkspaceCommandRunTool.js';
import { WorkspacePathGuard } from '../../../src/domain/ecosystem/mcp/workspace/WorkspacePathGuard.js';
import { WorkspaceMcpSessionRoots } from '../../../src/domain/ecosystem/mcp/workspace/WorkspaceMcpSessionRoots.js';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';

let rootA = '';
let rootB = '';

async function waitForPendingApproval(store: SqliteTurnControlStore, sessionId: string): Promise<string> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const approvalId = store.getPendingApprovalId(sessionId);
    if (approvalId) return approvalId;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no pending approval for session "${sessionId}"`);
}

beforeAll(async () => {
  rootA = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w2-a-'));
  rootB = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w2-b-'));
  await fs.writeFile(path.join(rootA, 'a.txt'), 'alpha', 'utf8');
  await fs.writeFile(path.join(rootA, '.env'), 'TOP_SECRET=1', 'utf8');
  await fs.writeFile(path.join(rootB, 'b.txt'), 'beta', 'utf8');
});

afterAll(async () => {
  await fs.rm(rootA, { recursive: true, force: true });
  await fs.rm(rootB, { recursive: true, force: true });
});

describe('W2 — WorkspaceFsPolicy session-aware resolution', () => {
  it('structurally blocks ephemeral sessions (never touches the filesystem)', async () => {
    const policy = new WorkspaceFsPolicy({ binding: ephemeralBinding() });
    await expect(policy.resolveForSession('read', path.join(rootA, 'a.txt')))
      .rejects.toThrow('ephemeral (conversation-only)');
    await expect(policy.resolveForSession('write', 'out.txt'))
      .rejects.toThrow('ephemeral (conversation-only)');
  });

  it('fails closed without a binding instead of falling back to process.cwd()', async () => {
    const policy = new WorkspaceFsPolicy({});
    await expect(policy.resolveForSession('read', 'a.txt'))
      .rejects.toThrow('refusing to fall back to process.cwd()');
  });

  it('resolves bound-session reads through the canonical containment', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const policy = new WorkspaceFsPolicy({
      binding: registry.getBinding('s-a'),
      sessionId: 's-a',
      containment: undefined,
    });
    const resolved = await policy.resolveForSession('read', 'a.txt');
    expect(resolved.access).toBe('read');
    expect(resolved.scope).toBe('workspace');
    expect(resolved.workspaceRoot.replace(/\\/g, '/').toLowerCase()).toBe(rootA.replace(/\\/g, '/').toLowerCase());
    expect(resolved.absolutePath.toLowerCase().endsWith('a.txt')).toBe(true);
  });

  it('raises WorkspaceEscapeRequiredError with a HITL payload for outside paths', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const policy = new WorkspaceFsPolicy({ binding: registry.getBinding('s-a'), sessionId: 's-a' });

    const rejection = await policy.resolveForSession('read', path.join(rootB, 'b.txt')).catch(
      (error: unknown) => error,
    );
    expect((rejection as { name?: string }).name).toBe('WorkspaceEscapeRequiredError');
    const escape = (rejection as { escape?: { approvalDescriptor: { actionDigest: string } } }).escape;
    expect(escape?.approvalDescriptor.actionDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('blocks blocklisted reads with the canonical rule id', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const policy = new WorkspaceFsPolicy({ binding: registry.getBinding('s-a'), sessionId: 's-a' });

    const rejection = await policy.resolveForSession('read', '.env').catch((error: unknown) => error);
    expect((rejection as { name?: string }).name).toBe('WorkspacePolicyBlockError');
    expect((rejection as { ruleId?: string }).ruleId).toBe('sensitive.env');
  });

  it('keeps the legacy sync API working with an explicit workspaceRoot', () => {
    const policy = new WorkspaceFsPolicy({ workspaceRoot: rootA });
    const resolved = policy.resolveReadPath('a.txt');
    expect(resolved.absolutePath.toLowerCase().endsWith('a.txt')).toBe(true);
  });
});

describe('W2 — WorkspacePathGuard unified canonical blocklist', () => {
  it('blocks credentials with the legacy message shapes', () => {
    const guard = new WorkspacePathGuard(rootA);
    expect(() => guard.resolve('.env')).toThrow('Access to sensitive file ".env" is blocked.');
    expect(() => guard.resolve('src/config/.env.production')).toThrow('Access to sensitive file ".env.production" is blocked.');
    expect(() => guard.resolve('keys/id_rsa')).toThrow('Access to sensitive file "id_rsa" is blocked.');
    expect(() => guard.resolve('certs/cert.key')).toThrow('Access to sensitive file "cert.key" is blocked.');
  });

  it('blocks git metadata through the canonical vcs rule', () => {
    const guard = new WorkspacePathGuard(rootA);
    expect(() => guard.resolve('.git/config')).toThrow('Access to Git metadata directory is blocked.');
  });

  it('still rejects traversal and dangerous roots', () => {
    const guard = new WorkspacePathGuard(rootA);
    expect(() => guard.resolve('../outside.txt')).toThrow('Path traversal detected');
    expect(() => new WorkspacePathGuard('/')).toThrow('dangerous system directory');
  });

  it('keeps credential-adjacent cloud directories blocked by the canonical rules', () => {
    const guard = new WorkspacePathGuard(rootA);
    expect(() => guard.resolve('.ssh/id_rsa')).toThrow('blocked');
  });
});

describe('W2 — WorkspaceMcpSessionRoots multi-workspace resolution', () => {
  it('resolves default, session-bound and ephemeral roots per session', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    await registry.bindSession('s-eph', ephemeralBinding());
    const roots = new WorkspaceMcpSessionRoots({ defaultRoot: rootB, bindingProvider: registry });

    const unbound = roots.resolveRootForSession('s-nobody');
    expect(unbound.status).toBe('default');
    if (unbound.status === 'default') {
      expect(unbound.root).toBe(path.resolve(rootB));
    }

    const bound = roots.resolveRootForSession('s-a');
    expect(bound.status).toBe('session-bound');
    if (bound.status === 'session-bound') {
      expect(bound.workspaceId).toBe('ws-a');
      // The registry normalizes roots to forward slashes at bind time.
      expect(bound.root.replace(/\\/g, '/')).toBe(rootA.replace(/\\/g, '/'));
    }

    expect(roots.resolveRootForSession('s-eph').status).toBe('ephemeral-blocked');
    expect(roots.resolveRootForSession(undefined).status).toBe('default');
  });

  it('caches one guard per resolved root', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    await registry.bindSession('s-a2', boundBinding(rootA, 'ws-a'));
    const roots = new WorkspaceMcpSessionRoots({ defaultRoot: rootB, bindingProvider: registry });

    const first = roots.resolveRootForSession('s-a');
    const second = roots.resolveRootForSession('s-a2');
    if (first.status !== 'session-bound' || second.status !== 'session-bound') {
      throw new Error('expected session-bound resolutions');
    }
    expect(roots.guardForRoot(first.root)).toBe(roots.guardForRoot(second.root));
  });
});

describe('W2 — WorkspaceCommandSessionGate wired to the real barrier', () => {
  it('blocks unbound and ephemeral sessions structurally', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-eph', ephemeralBinding());
    const gate = new WorkspaceCommandSessionGate({ registry });

    expect((await gate.evaluateCommand('s-nobody', 'node -v', '.')).outcome).toBe('BLOCKED_UNBOUND');
    expect((await gate.evaluateCommand('s-eph', 'node -v', '.')).outcome).toBe('BLOCKED_EPHEMERAL');
  });

  it('allows clean inside-root command plans', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const gate = new WorkspaceCommandSessionGate({ registry });

    const outcome = await gate.evaluateCommand('s-a', 'node -e "console.log(1)"', '.');
    expect(outcome.outcome).toBe('ALLOWED');
    if (outcome.outcome === 'ALLOWED') {
      expect(outcome.workspaceId).toBe('ws-a');
      expect(outcome.cwd.toLowerCase().startsWith(rootA.toLowerCase())).toBe(true);
    }
  });

  it('fails closed on escapes when no admitter is configured', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const gate = new WorkspaceCommandSessionGate({ registry });

    const outcome = await gate.evaluateCommand('s-a', 'node -v', rootB);
    expect(outcome.outcome).toBe('ESCAPE_BLOCKED');
    if (outcome.outcome === 'ESCAPE_BLOCKED') {
      expect(outcome.escape.approvalDescriptor.actionDigest).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('routes escapes through the real barrier and resumes after human approval', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store);
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const gate = new WorkspaceCommandSessionGate({
      registry,
      admitter: new WorkspaceCommandBarrierAdmitter(control),
    });

    const gatePromise = gate.evaluateCommand('s-a', 'node -v', rootB);
    const approvalId = await waitForPendingApproval(store, 's-a');
    await store.recordDecision(approvalId, 'approved', 'human');
    const outcome = await gatePromise;

    expect(outcome.outcome).toBe('ESCAPE_DECIDED');
    if (outcome.outcome === 'ESCAPE_DECIDED') {
      expect(outcome.decision).toBe('approved');
      expect(outcome.escape.reason).toBe('ABSOLUTE_OUTSIDE');
    }
  });

  it('blocks the command when the human rejects the escape (denial tally)', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { denialBreakerThreshold: 3 });
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const gate = new WorkspaceCommandSessionGate({
      registry,
      admitter: new WorkspaceCommandBarrierAdmitter(control),
    });

    const gatePromise = gate.evaluateCommand('s-a', 'node -v', rootB);
    const approvalId = await waitForPendingApproval(store, 's-a');
    await store.recordDecision(approvalId, 'rejected', 'human');
    const outcome = await gatePromise;

    expect(outcome.outcome).toBe('ESCAPE_DECIDED');
    if (outcome.outcome === 'ESCAPE_DECIDED') {
      expect(outcome.decision).toBe('rejected');
      expect(outcome.denialCount).toBe(1);
    }
  });
});

describe('W2 — WorkspaceCommandRunTool end-to-end with the session gate', () => {
  function makeTool(gate: WorkspaceCommandSessionGate): WorkspaceCommandRunTool {
    const fakeApproval = {
      consumeApproval: async () => true,
    } as unknown as WorkspaceCommandApprovalService;
    return new WorkspaceCommandRunTool(undefined, fakeApproval, undefined, gate);
  }

  it('blocks ephemeral sessions before any approval consumption', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-eph', ephemeralBinding());
    const tool = makeTool(new WorkspaceCommandSessionGate({ registry }));

    const response = JSON.parse(await tool.execute({
      command: 'node -v',
      operationId: 'op-1',
      sessionId: 's-eph',
    })) as { success: boolean; blocked?: boolean; reason?: string };

    expect(response.success).toBe(false);
    expect(response.blocked).toBe(true);
    expect(response.reason).toBe('ephemeral-session');
  });

  it('runs an inside-root command for a bound session', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const tool = makeTool(new WorkspaceCommandSessionGate({ registry }));

    const response = JSON.parse(await tool.execute({
      command: 'node -e "process.stdout.write(\'gate-ok\')"',
      operationId: 'op-2',
      sessionId: 's-a',
      timeoutMs: 20000,
    })) as { success: boolean; stdout?: string };

    expect(response.success).toBe(true);
    expect(response.stdout).toContain('gate-ok');
  });

  it('blocks an outside-root command when the human rejects the HITL escape', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { denialBreakerThreshold: 3 });
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const tool = makeTool(new WorkspaceCommandSessionGate({
      registry,
      admitter: new WorkspaceCommandBarrierAdmitter(control),
    }));

    const executePromise = tool.execute({
      command: 'node -v',
      operationId: 'op-3',
      sessionId: 's-a',
      cwd: rootB,
    });
    const approvalId = await waitForPendingApproval(store, 's-a');
    await store.recordDecision(approvalId, 'rejected', 'human');
    const response = JSON.parse(await executePromise) as {
      success: boolean;
      blocked?: boolean;
      reason?: string;
      hitl?: { decision: string; denialCount?: number };
    };

    expect(response.success).toBe(false);
    expect(response.blocked).toBe(true);
    expect(response.reason).toBe('outside-workspace');
    expect(response.hitl?.decision).toBe('rejected');
    expect(response.hitl?.denialCount).toBe(1);
  });
});
