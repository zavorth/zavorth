/**
 * NativeControlTools tests — validates the native high-danger Zod tools
 * (ProcessControlTool and TerminalSessionTool) wired to the
 * AgentActionBarrier, the SandboxedPathEnforcer, the
 * PhysicalProcessPreemptor and the durable event journal.
 *
 * Proven invariants:
 * - ProcessControlTool: moderate session inventory listing; termination of
 *   session-owned pids only (out-of-tree kills forbidden); fail-closed
 *   while the human holds the wheel.
 * - TerminalSessionTool: ephemeral sessions refused with ZERO OS spawn;
 *   inside-root execution allowed for bound sessions; out-of-workspace
 *   cwds fail closed when allowEscape is false and route through the real
 *   barrier HITL when allowEscape is true; a long-running command is
 *   physically killed within 10ms of takeWheel(); lifecycle events are
 *   persisted in the journal.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { SqliteEventJournal } from '../../../src/domain/agent-control/SqliteEventJournal.js';
import { WorkspaceRegistry, boundBinding, ephemeralBinding } from '../../../src/domain/workspace/index.js';
import { SandboxedPathEnforcer } from '../../../src/domain/workspace/SandboxedPathEnforcer.js';
import { WorkspaceCommandBarrierAdmitter } from '../../../src/domain/ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';
import { PhysicalProcessPreemptor } from '../../../src/infrastructure/execution/PhysicalProcessPreemptor.js';
import { RuntimeEventBusBridge } from '../../../src/infrastructure/execution/RuntimeEventBusBridge.js';
import { WorkspaceBoundTerminalRuntime } from '../../../src/infrastructure/execution/WorkspaceBoundTerminalRuntime.js';
import { ProcessControlTool } from '../../../src/domain/agent-control/tools/ProcessControlTool.js';
import { TerminalSessionTool } from '../../../src/domain/agent-control/tools/TerminalSessionTool.js';
import {
  ActionAuditTool,
  createNativeControlTools,
} from '../../../src/domain/agent-control/index.js';

let rootA = '';
let rootB = '';
let shortCommand = '';
let longCommand = '';

async function waitForPendingApproval(store: SqliteTurnControlStore, sessionId: string): Promise<string> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const approvalId = store.getPendingApprovalId(sessionId);
    if (approvalId) return approvalId;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no pending approval for session "${sessionId}"`);
}

async function waitForSessionPid(preemptor: PhysicalProcessPreemptor, sessionId: string): Promise<number> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const pids = preemptor.activePids(sessionId);
    if (pids.length > 0) return pids[0] as number;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no live process registered for session "${sessionId}"`);
}

beforeAll(async () => {
  rootA = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-nct-a-'));
  rootB = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-nct-b-'));
  await fs.writeFile(path.join(rootA, 'short.js'), 'process.exit(0);', 'utf8');
  await fs.writeFile(path.join(rootA, 'long.js'), 'setTimeout(() => {}, 60000);', 'utf8');
  // Shell lines: quoted executable + quoted script (cmd.exe and POSIX safe).
  shortCommand = `"${process.execPath}" "${path.join(rootA, 'short.js')}"`;
  longCommand = `"${process.execPath}" "${path.join(rootA, 'long.js')}"`;
});

afterAll(async () => {
  await fs.rm(rootA, { recursive: true, force: true });
  await fs.rm(rootB, { recursive: true, force: true });
});

interface ToolsHarness {
  store: SqliteTurnControlStore;
  control: AgentTurnControl;
  registry: WorkspaceRegistry;
  preemptor: PhysicalProcessPreemptor;
  bus: AgentControlEventBus;
  bridge: RuntimeEventBusBridge;
  journal: SqliteEventJournal;
  runtime: WorkspaceBoundTerminalRuntime;
  processTool: ProcessControlTool;
  terminalTool: TerminalSessionTool;
}

async function createHarness(): Promise<ToolsHarness> {
  const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
  const control = new AgentTurnControl(store, { approvalTimeoutMs: 15000 });
  const registry = new WorkspaceRegistry();
  await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
  await registry.bindSession('s-eph', ephemeralBinding());
  const preemptor = new PhysicalProcessPreemptor();
  const bus = new AgentControlEventBus();
  const bridge = new RuntimeEventBusBridge({ bus });
  const journal = new SqliteEventJournal({ dbPath: ':memory:' });
  bus.attachJournal(journal);
  const barrierAdmitter = new WorkspaceCommandBarrierAdmitter(control);
  const runtime = new WorkspaceBoundTerminalRuntime({
    registry,
    barrier: control.barrier,
    preemptor,
    events: bridge,
    escapeAdmitter: barrierAdmitter,
  });
  const enforcer = new SandboxedPathEnforcer({
    registry,
    escapeAdmitter: barrierAdmitter,
  });
  return {
    store,
    control,
    registry,
    preemptor,
    bus,
    bridge,
    journal,
    runtime,
    processTool: new ProcessControlTool({ barrier: control.barrier, preemptor }),
    terminalTool: new TerminalSessionTool({ enforcer, runtime, preemptor }),
  };
}

describe('ProcessControlTool — session process inventory and termination', () => {
  let harness: ToolsHarness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  it('lists the session live process inventory (moderate danger)', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: longCommand,
      shell: true,
      cwd: '.',
    });

    const result = await harness.processTool.execute({ action: 'list' }, { sessionId: 's-a' });
    expect(result.success).toBe(true);
    const data = result.data as { dangerLevel: string; processes: number[] };
    expect(data.dangerLevel).toBe('moderate');
    expect(data.processes).toContain(handle.pid);

    harness.preemptor.terminate(handle.pid as number, 's-a', true);
    await handle.exit;
  });

  it('refuses to terminate pids outside the session tree', async () => {
    const result = await harness.processTool.execute(
      { action: 'terminate', pid: 999_999, force: true },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('not registered under this session');
  });

  it('terminates a session-owned pid (dangerous, membership validated)', async () => {
    const handle = await harness.runtime.spawn({
      sessionId: 's-a',
      command: longCommand,
      shell: true,
      cwd: '.',
    });
    expect(handle.pid).not.toBeNull();

    const result = await harness.processTool.execute(
      { action: 'terminate', pid: handle.pid, force: true },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(true);
    const data = result.data as { dangerLevel: string; pid: number; forced: boolean };
    expect(data.dangerLevel).toBe('dangerous');
    expect(data.forced).toBe(true);

    const exit = await handle.exit;
    expect(exit.code === 0).toBe(false);
  });

  it('fails closed while the human holds the wheel', async () => {
    await harness.control.takeWheel({ sessionId: 's-a', scope: 'all' });

    const result = await harness.processTool.execute(
      { action: 'terminate', pid: 424_242, force: true },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('human holds the wheel');
  });
});

describe('TerminalSessionTool — jailed governed execution', () => {
  let harness: ToolsHarness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  it('refuses ephemeral sessions with zero OS spawn', async () => {
    const result = await harness.terminalTool.execute(
      { command: shortCommand },
      { sessionId: 's-eph' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('ephemeral (conversation-only)');
    expect(harness.preemptor.activePids('s-eph')).toEqual([]);
    expect(harness.preemptor.killCount('s-eph')).toBe(0);
  });

  it('runs a command inside the bound root for a bound session', async () => {
    const result = await harness.terminalTool.execute(
      { command: shortCommand },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(true);
    const data = result.data as { exitCode: number; pid: number | null; dangerLevel: string };
    expect(data.exitCode).toBe(0);
    expect(data.pid).not.toBeNull();
    expect(data.dangerLevel).toBe('dangerous');
  });

  it('blocks out-of-workspace cwds fail-closed when allowEscape is false', async () => {
    const pidsBefore = harness.preemptor.activePids('s-a');
    const result = await harness.terminalTool.execute(
      { command: shortCommand, cwd: rootB, allowEscape: false },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('outside the workspace');
    expect(harness.preemptor.activePids('s-a')).toEqual(pidsBefore);
  });

  it('routes an allowed escape through the barrier HITL and resumes', async () => {
    const executePromise = harness.terminalTool.execute(
      { command: shortCommand, cwd: rootB, allowEscape: true },
      { sessionId: 's-a' },
    );
    const approvalId = await waitForPendingApproval(harness.store, 's-a');
    await harness.store.recordDecision(approvalId, 'approved', 'human');
    const result = await executePromise;

    expect(result.success).toBe(true);
    const data = result.data as { cwd: string };
    expect(data.cwd.replace(/\\/g, '/')).toBe(rootB.replace(/\\/g, '/'));
  });

  it('blocks a rejected escape with the denial tally', async () => {
    const executePromise = harness.terminalTool.execute(
      { command: shortCommand, cwd: rootB, allowEscape: true },
      { sessionId: 's-a' },
    );
    const approvalId = await waitForPendingApproval(harness.store, 's-a');
    await harness.store.recordDecision(approvalId, 'rejected', 'human');
    const result = await executePromise;

    expect(result.success).toBe(false);
    expect(result.error).toContain('rejected');
    const data = result.data as { hitl: { decision: string; denialCount: number } };
    expect(data.hitl.decision).toBe('rejected');
    expect(data.hitl.denialCount).toBe(1);
  });

  it('physically kills a long-running command within 10ms of takeWheel', async () => {
    const executePromise = harness.terminalTool.execute(
      { command: longCommand, timeoutMs: 60000 },
      { sessionId: 's-a' },
    );
    const pid = await waitForSessionPid(harness.preemptor, 's-a');

    const t0 = Date.now();
    const takeResult = await harness.control.takeWheel({ sessionId: 's-a', scope: 'terminal' });
    expect(takeResult.preemptedCount).toBe(1);

    const records = harness.preemptor.getKillRecords('s-a');
    expect(records).toHaveLength(1);
    expect(records[0]?.pid).toBe(pid);
    expect((records[0]?.killedAt ?? Number.MAX_SAFE_INTEGER) - t0).toBeLessThan(10);

    const result = await executePromise;
    expect(result.success).toBe(false);
    const data = result.data as { interrupted: boolean; timedOut: boolean };
    expect(data.interrupted).toBe(true);
    expect(data.timedOut).toBe(false);
  });

  it('persists terminal lifecycle events in the durable journal', async () => {
    const result = await harness.terminalTool.execute(
      { command: shortCommand },
      { sessionId: 's-a' },
    );
    expect(result.success).toBe(true);
    await harness.bridge.flush();

    const events = harness.journal.getEventsAfter('s-a', 0).map((event) => event.type);
    expect(events).toContain('terminal.spawned');
    expect(events).toContain('terminal.exited');
  });
});

describe('ActionAuditTool — durable causal trail inspection', () => {
  function makeAuditRig(): { bus: AgentControlEventBus; journal: SqliteEventJournal; tool: ActionAuditTool } {
    const bus = new AgentControlEventBus();
    const journal = new SqliteEventJournal({ dbPath: ':memory:' });
    bus.attachJournal(journal);
    return { bus, journal, tool: new ActionAuditTool({ journal }) };
  }

  it('reads persisted events with default pagination and cursor paging', async () => {
    const rig = makeAuditRig();
    for (let index = 1; index <= 60; index += 1) {
      rig.bus.dispatch('s-j', { type: 'tick', payload: { index } });
    }

    const firstPage = await rig.tool.execute({}, { sessionId: 's-j' });
    expect(firstPage.success).toBe(true);
    const firstData = firstPage.data as { count: number; events: { sequenceId: number }[] };
    expect(firstData.count).toBe(50);
    expect(firstData.events[0]?.sequenceId).toBe(1);
    expect(firstData.events[49]?.sequenceId).toBe(50);

    const secondPage = await rig.tool.execute({ cursor: 50 }, { sessionId: 's-j' });
    const secondData = secondPage.data as { count: number; events: { sequenceId: number }[] };
    expect(secondData.count).toBe(10);
    expect(secondData.events[0]?.sequenceId).toBe(51);
    expect(secondData.events[9]?.sequenceId).toBe(60);
  });

  it('filters persisted events by exact event type', async () => {
    const rig = makeAuditRig();
    rig.bus.dispatch('s-f', { type: 'terminal.spawned', payload: { pid: 1 } });
    rig.bus.dispatch('s-f', { type: 'terminal.exited', payload: { pid: 1 } });
    rig.bus.dispatch('s-f', { type: 'terminal.spawned', payload: { pid: 2 } });
    rig.bus.dispatch('s-f', { type: 'other', payload: {} });
    rig.bus.dispatch('s-f', { type: 'other', payload: {} });

    const result = await rig.tool.execute({ eventType: 'terminal.spawned' }, { sessionId: 's-f' });
    expect(result.success).toBe(true);
    const data = result.data as { count: number; eventType: string | null; events: { type: string }[] };
    expect(data.count).toBe(2);
    expect(data.eventType).toBe('terminal.spawned');
    expect(data.events.every((event) => event.type === 'terminal.spawned')).toBe(true);
  });

  it('validates the limit bound and resolves the session from the context', async () => {
    const rig = makeAuditRig();
    rig.bus.dispatch('s-v', { type: 'tick' });

    const overLimit = await rig.tool.execute({ limit: 300 }, { sessionId: 's-v' });
    expect(overLimit.success).toBe(false);
    expect(overLimit.error).toContain('200');

    const atMax = await rig.tool.execute({ limit: 200 }, { sessionId: 's-v' });
    expect(atMax.success).toBe(true);

    const noSessionAnywhere = await rig.tool.execute({});
    expect(noSessionAnywhere.success).toBe(false);
    expect(noSessionAnywhere.error).toContain('sessionId must be provided');
  });

  it('inspects the real terminal trail after a governed run', async () => {
    const harness = await createHarness();
    const run = await harness.terminalTool.execute(
      { command: shortCommand },
      { sessionId: 's-a' },
    );
    expect(run.success).toBe(true);
    await harness.bridge.flush();

    const spawned = harness.journal.getEventsAfter('s-a', 0, { eventType: 'terminal.spawned' });
    expect(spawned.length).toBeGreaterThanOrEqual(1);
    const payload = spawned[0]?.payload as { pid: number | null };
    expect(payload.pid).not.toBeNull();
  });
});

describe('createNativeControlTools — canonical assembly', () => {
  it('assembles the trio with canonical metadata and a working audit tool', async () => {
    const harness = await createHarness();
    const tools = createNativeControlTools({
      control: harness.control,
      registry: harness.registry,
      preemptor: harness.preemptor,
      runtime: harness.runtime,
      journal: harness.journal,
    });

    expect(tools.processControlTool.name).toBe('process.control');
    expect(tools.processControlTool.dangerLevel).toBe('dangerous');
    expect(tools.terminalSessionTool.name).toBe('terminal.session');
    expect(tools.terminalSessionTool.dangerLevel).toBe('dangerous');
    expect(tools.actionAuditTool.name).toBe('action.audit');
    expect(tools.actionAuditTool.dangerLevel).toBe('safe');
    expect(tools.actionAuditTool.category).toBe('INTERNAL');
    expect(tools.enforcer).toBeDefined();

    const smoke = await tools.terminalSessionTool.execute(
      { command: shortCommand },
      { sessionId: 's-a' },
    );
    expect(smoke.success).toBe(true);
  });
});
