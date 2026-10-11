/**
 * PhysicalPreemption tests â€” proves that Take the Wheel preemption aborts
 * are bound to real OS subprocesses: a simulated long-running command is
 * physically terminated by the operating system (taskkill tree kill on
 * Windows) within the takeover tick, with the kill dispatch landing well
 * under 10ms. Uses the real AgentTurnControl + in-memory SQLite.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { PhysicalProcessPreemptor } from '../../../src/infrastructure/execution/PhysicalProcessPreemptor.js';
import { RuntimeEventBusBridge, DEFAULT_BRIDGE_BUFFER_LIMIT } from '../../../src/infrastructure/execution/RuntimeEventBusBridge.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';

/** Resolves when the process physically exits at the OS level. */
function waitForExit(child: ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
}

/** Spawns a simulated long-running command (60s timer). */
function spawnLongRunning(): ChildProcess {
  return spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('PhysicalProcessPreemptor â€” physical kill on takeover', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;
  let preemptor: PhysicalProcessPreemptor;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store);
    preemptor = new PhysicalProcessPreemptor();
  });

  it('physically terminates a long-running subprocess when the human takes the wheel', async () => {
    const admission = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(admission).not.toBeNull();

    const child = spawnLongRunning();
    const exitPromise = waitForExit(child);
    const binding = preemptor.bindSignal(admission?.signal as AbortSignal, child, 'default');
    expect(binding.isKilled()).toBe(false);

    const t0 = Date.now();
    const result = await control.takeWheel({ scope: 'terminal' });

    // Kill dispatched synchronously inside the preemption tick (< 10ms).
    expect(result.preemptedCount).toBe(1);
    expect(binding.isKilled()).toBe(true);
    const records = preemptor.getKillRecords('default');
    expect(records).toHaveLength(1);
    expect(records[0]?.pid).toBe(child.pid);
    expect(records[0]?.reason).toBe('preempted_by_human');
    expect((records[0]?.killedAt ?? Number.MAX_SAFE_INTEGER) - t0).toBeLessThan(10);

    // Physical termination: the OS actually killed the process (not a
    // graceful exit), eliminating the background zombie.
    const exit = await exitPromise;
    expect(exit.code === 0).toBe(false);
  });

  it('leaves processes alive when the takeover scope does not match', async () => {
    const admission = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(admission).not.toBeNull();

    const child = spawnLongRunning();
    const exitPromise = waitForExit(child);
    const binding = preemptor.bindSignal(admission?.signal as AbortSignal, child, 'default');

    await control.takeWheel({ scope: 'git:push' });

    expect(binding.isKilled()).toBe(false);
    expect(preemptor.killCount('default')).toBe(0);

    // Still running after a grace period (no zombie-style premature kill).
    const survivor = await Promise.race([
      exitPromise.then(() => 'exited' as const),
      sleep(150).then(() => 'alive' as const),
    ]);
    expect(survivor).toBe('alive');

    binding.dispose();
    child.kill();
    await exitPromise;
  });

  it('kills every bound process on root-level abortAll', async () => {
    const first = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    const second = await control.barrier.admit('default', { toolName: 'database:migrate', surface: 'filesystem' });
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    const childA = spawnLongRunning();
    const childB = spawnLongRunning();
    const exitA = waitForExit(childA);
    const exitB = waitForExit(childB);
    preemptor.bindSignal(first?.signal as AbortSignal, childA, 'default');
    preemptor.bindSignal(second?.signal as AbortSignal, childB, 'default');

    control.barrier.abortAll('preempted_by_human');

    const [exitOne, exitTwo] = await Promise.all([exitA, exitB]);
    expect(exitOne.code === 0).toBe(false);
    expect(exitTwo.code === 0).toBe(false);
    expect(preemptor.killCount('default')).toBe(2);
  });
});

describe('RuntimeEventBusBridge â€” fire-and-forget ingestion', () => {
  it('feeds the bus asynchronously with monotonic sequenceIds and trace metadata', async () => {
    const bus = new AgentControlEventBus();
    const bridge = new RuntimeEventBusBridge({ bus });

    bridge.emit('agent.execution.started', { runId: 'run-1', traceId: 'tr-1' });
    bridge.emit('agent.stream.assistant', { phase: 'delta', delta: 'hello' });

    // Fire-and-forget: nothing dispatched synchronously.
    expect(bus.latestSequence('runtime')).toBe(0);
    expect(bridge.pendingCount()).toBe(2);

    await bridge.flush();

    const events = bus.getEventsAfter('runtime', 0);
    expect(events).toHaveLength(2);
    expect(events[0]?.sequenceId).toBe(1);
    expect(events[1]?.sequenceId).toBe(2);
    expect(events[0]?.traceId).toBe('tr-1');
    expect(events[0]?.runId).toBe('run-1');
    // Defaults applied when the payload carries no identity.
    expect(events[1]?.traceId).toBe('trace-runtime');
    expect(events[1]?.runId).toBe('unattributed');
    expect(bridge.drainedCount()).toBe(2);
    expect(bridge.droppedCount()).toBe(0);
  });

  it('routes events by payload sessionId with the runtime fallback', async () => {
    const bus = new AgentControlEventBus();
    const bridge = new RuntimeEventBusBridge({ bus });

    bridge.emit('agent.execution.started', { sessionId: 'session-9' });
    bridge.emit('agent.execution.started', {});

    await bridge.flush();

    expect(bus.getEventsAfter('session-9', 0)).toHaveLength(1);
    expect(bus.getEventsAfter('runtime', 0)).toHaveLength(1);
  });

  it('drops the oldest buffered events on overflow and keeps the newest telemetry', async () => {
    expect(DEFAULT_BRIDGE_BUFFER_LIMIT).toBe(2048);

    const bus = new AgentControlEventBus();
    const bridge = new RuntimeEventBusBridge({ bus, bufferLimit: 8 });

    for (let index = 1; index <= 12; index += 1) {
      bridge.emit('agent.stream.tool', { index });
    }
    expect(bridge.pendingCount()).toBe(8);
    expect(bridge.droppedCount()).toBe(4);

    await bridge.flush();

    const events = bus.getEventsAfter('runtime', 0);
    expect(events).toHaveLength(8);
    // Oldest dropped, newest telemetry wins: payload indices 5..12 survive.
    expect(events.map((event) => (event.payload as { index: number }).index)).toEqual(
      [5, 6, 7, 8, 9, 10, 11, 12],
    );
    // Bus sequenceIds are assigned at dispatch time (monotonic, gap-free).
    expect(events[0]?.sequenceId).toBe(1);
    expect(events[events.length - 1]?.sequenceId).toBe(8);
  });

  it('preserves strict event order under a rapid burst', async () => {
    const bus = new AgentControlEventBus();
    const bridge = new RuntimeEventBusBridge({ bus });

    for (let index = 1; index <= 100; index += 1) {
      bridge.emit('tick', { index });
    }
    await bridge.flush();

    const events = bus.getEventsAfter('runtime', 0);
    expect(events.map((event) => event.sequenceId)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(events.map((event) => (event.payload as { index: number }).index)).toEqual(
      Array.from({ length: 100 }, (_, i) => i + 1),
    );
  });

  it('stops ingestion after dispose and drains the remaining buffer', async () => {
    const bus = new AgentControlEventBus();
    const bridge = new RuntimeEventBusBridge({ bus });

    bridge.emit('before-dispose', {});
    await bridge.dispose();
    bridge.emit('after-dispose', {});

    expect(bridge.pendingCount()).toBe(0);
    expect(bus.getEventsAfter('runtime', 0)).toHaveLength(1);
    expect(bus.getEventsAfter('runtime', 0)[0]?.type).toBe('before-dispose');
  });
});
