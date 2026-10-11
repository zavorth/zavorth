/**
 * WorkspaceIntegrationW3 tests — validates the physical terminal wiring
 * (Fase W3): the WorkspaceBoundTerminalRuntime cohesive port connecting the
 * WorkspaceBinding jail, the AgentActionBarrier admission + HITL escape, the
 * PhysicalProcessPreemptor (real OS tree kill under 10ms on takeWheel) and
 * the terminal lifecycle event flow through the RuntimeEventBusBridge into
 * the AgentControlEventBus.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { WorkspaceRegistry, boundBinding, ephemeralBinding } from '../../../src/domain/workspace/index.js';
import { normalizePath } from '../../../src/domain/workspace/CanonicalWorkspaceContainment.js';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { PhysicalProcessPreemptor } from '../../../src/infrastructure/execution/PhysicalProcessPreemptor.js';
import { RuntimeEventBusBridge } from '../../../src/infrastructure/execution/RuntimeEventBusBridge.js';
import { WorkspaceBoundTerminalRuntime } from '../../../src/infrastructure/execution/WorkspaceBoundTerminalRuntime.js';
import { WorkspaceCommandBarrierAdmitter } from '../../../src/domain/ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';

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
  rootA = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w3-a-'));
  rootB = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w3-b-'));
});

afterAll(async () => {
  await fs.rm(rootA, { recursive: true, force: true });
  await fs.rm(rootB, { recursive: true, force: true });
});

interface W3Harness {
  store: SqliteTurnControlStore;
  control: AgentTurnControl;
  registry: WorkspaceRegistry;
  preemptor: PhysicalProcessPreemptor;
  bus: AgentControlEventBus;
  bridge: RuntimeEventBusBridge;
  runtime: WorkspaceBoundTerminalRuntime;
}

async function createHarness(options: { withAdmitter?: boolean } = {}): Promise<W3Harness> {
  const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
  const control = new AgentTurnControl(store, { approvalTimeoutMs: 15000 });
  const registry = new WorkspaceRegistry();
  await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
  await registry.bindSession('s-eph', ephemeralBinding());
  const preemptor = new PhysicalProcessPreemptor();
  const bus = new AgentControlEventBus();
  const bridge = new RuntimeEventBusBridge({ bus });
  const runtime = new WorkspaceBoundTerminalRuntime({
    registry,
    barrier: control.barrier,
    preemptor,
    events: bridge,
    ...(options.withAdmitter === false ? {} : {
      escapeAdmitter: new WorkspaceCommandBarrierAdmitter(control),
    }),
  });
  return { store, control, registry, preemptor, bus, bridge, runtime };
}

describe('W3 — terminal jail against the WorkspaceBinding', () => {
  let harness: W3Harness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  it('structurally refuses ephemeral sessions before any OS process exists', async () => {
    const rejection = await harness.runtime.spawn({
      sessionId: 's-eph',
      command: process.execPath,
      args: ['-v'],
    }).catch((error: unknown) => error);

    expect((rejection as { name?: string }).name).toBe('WorkspaceTerminalBlockedError');
    expect((rejection as { reason?: string }).reason).toBe('ephemeral-session');
    expect(String(rejection)).toContain('conversation-only');
    // No spawn, no kill: nothing ever touched the OS.
    expect(harness.preemptor.killCount('s-eph')).toBe(0);
  });

  it('structurally refuses unbound sessions', async () => {
    const rejection = await harness.runtime.spawn({
      sessionId: 's-nobody',
      command: process.execPath,
      args: ['-v'],
    }).catch((error: unknown) => error);

    expect((rejection as { reason?: string }).reason).toBe('session-not-bound');
    expect(harness.preemptor.killCount()).toBe(0);
  });

  it('refuses agent spawns while the human holds the wheel', async () => {
    await harness.control.takeWheel({ scope: 'all', sessionId: 's-a' });
    const rejection = await harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-v'],
    }).catch((error: unknown) => error);

    expect((rejection as { reason?: string }).reason).toBe('agent-does-not-hold-the-wheel');
  });

  it('fails closed on cwd escapes without an admitter', async () => {
    const harnessNoAdmitter = await createHarness({ withAdmitter: false });
    const rejection = await harnessNoAdmitter.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-v'],
      cwd: rootB,
    }).catch((error: unknown) => error);

    expect((rejection as { reason?: string }).reason).toBe('escape-blocked');
    expect(harnessNoAdmitter.preemptor.killCount('s-a')).toBe(0);
  });

  it('resumes a cwd escape after human approval through the real barrier', async () => {
    const spawnPromise = harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-e', 'process.exit(0)'],
      cwd: rootB,
    });
    const approvalId = await waitForPendingApproval(harness.store, 's-a');
    await harness.store.recordDecision(approvalId, 'approved', 'human');
    const handle = await spawnPromise;

    expect(handle.cwd.replace(/\\/g, '/')).toBe(normalizePath(rootB));
    const exit = await handle.exit;
    expect(exit.code).toBe(0);
  });

  it('blocks a rejected escape with the denial tally from the barrier', async () => {
    const spawnPromise = harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-v'],
      cwd: rootB,
    });
    const approvalId = await waitForPendingApproval(harness.store, 's-a');
    await harness.store.recordDecision(approvalId, 'rejected', 'human');
    const rejection = await spawnPromise.catch((error: unknown) => error);

    expect((rejection as { reason?: string }).reason).toBe('escape-rejected');
    expect((rejection as { denialCount?: number }).denialCount).toBe(1);
    expect(harness.preemptor.killCount('s-a')).toBe(0);
  });
});

describe('W3 — physical preemption of jailed terminals', () => {
  let harness: W3Harness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  it('physically kills a long-running terminal process within 10ms of takeWheel', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 60000)'],
      cwd: '.',
    });
    expect(handle.pid).not.toBeNull();

    const exitPromise = handle.exit;
    const t0 = Date.now();
    const takeResult = await harness.control.takeWheel({ scope: 'terminal', sessionId: 's-a' });

    expect(takeResult.preemptedCount).toBe(1);
    const records = harness.preemptor.getKillRecords('s-a');
    expect(records).toHaveLength(1);
    expect(records[0]?.pid).toBe(handle.pid);
    expect(records[0]?.reason).toBe('preempted_by_human');
    expect((records[0]?.killedAt ?? Number.MAX_SAFE_INTEGER) - t0).toBeLessThan(10);

    // Physical termination at the OS level (non-graceful, no zombie).
    const exit = await exitPromise;
    expect(exit.code === 0).toBe(false);
    expect(exit.interrupted).toBe(true);
  });
});

describe('W3 — terminal lifecycle events through the event bus bridge', () => {
  let harness: W3Harness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  it('publishes spawned and exited events for a normal run', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-e', 'process.exit(0)'],
      cwd: '.',
    });
    const exit = await handle.exit;
    expect(exit.code).toBe(0);
    expect(exit.interrupted).toBe(false);

    await harness.bridge.flush();
    const events = harness.bus.getEventsAfter('s-a', 0);
    expect(events.map((event) => event.type)).toEqual(['terminal.spawned', 'terminal.exited']);

    const spawned = events[0]?.payload as { pid: number | null; cwd: string; command: string };
    expect(spawned.pid).toBe(handle.pid);
    expect(spawned.cwd.replace(/\\/g, '/')).toBe(normalizePath(path.join(rootA)));
    expect(spawned.command).toBe(process.execPath);

    const exited = events[1]?.payload as { pid: number | null; code: number | null; durationMs: number };
    expect(exited.code).toBe(0);
    expect(exited.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('publishes spawned, interrupted and exited in order on preemption', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 60000)'],
      cwd: '.',
    });
    const exitPromise = handle.exit;
    await harness.control.takeWheel({ scope: 'terminal', sessionId: 's-a' });
    const exit = await exitPromise;
    expect(exit.interrupted).toBe(true);

    await harness.bridge.flush();
    const events = harness.bus.getEventsAfter('s-a', 0);
    expect(events.map((event) => event.type)).toEqual([
      'terminal.spawned',
      'terminal.interrupted',
      'terminal.exited',
    ]);
    const interrupted = events[1]?.payload as { reason: string };
    expect(interrupted.reason).toBe('preempted_by_human');
    const exited = events[2]?.payload as { code: number | null };
    expect(exited.code === 0).toBe(false);
  });

  it('routes lifecycle events to the owning session on the bus', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: process.execPath,
      args: ['-e', 'process.exit(0)'],
    });
    await handle.exit;
    await harness.bridge.flush();

    expect(harness.bus.getEventsAfter('s-a', 0).length).toBeGreaterThanOrEqual(2);
    expect(harness.bus.getEventsAfter('s-eph', 0)).toHaveLength(0);
    expect(harness.bus.latestSequence('s-a')).toBe(harness.bus.getEventsAfter('s-a', 0).length);
  });
});
