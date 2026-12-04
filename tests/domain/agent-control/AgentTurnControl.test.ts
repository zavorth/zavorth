/**
 * AgentTurnControl unit tests — validates the Take the Wheel v2 subdomain:
 * mutual exclusion (ActionBarrier), denial circuit breaker (denial_tally),
 * Ed25519 cryptographic receipts, timeout fail-closed, and SQLite
 * persistence. All tests run against in-memory SQLite for isolation.
 */

import { AgentActionBarrier } from '../../../src/domain/agent-control/AgentActionBarrier.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { AgentControlEventTypes, AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { ApprovalSigner } from '../../../src/domain/agent-control/ApprovalSigner.js';
import { ActionCompensator } from '../../../src/domain/agent-control/ActionCompensator.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';
import type { AgentActionDescriptor, TurnControlStore } from '../../../src/domain/agent-control/types.js';

function makeAction(overrides: Partial<AgentActionDescriptor> = {}): Omit<AgentActionDescriptor, 'actionDigest'> {
  return {
    toolName: 'shell_exec',
    toolArgs: { command: 'ls -la' },
    riskClass: 'high',
    surface: 'terminal',
    proposedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('AgentActionBarrier', () => {
  let store: SqliteTurnControlStore;
  let barrier: AgentActionBarrier;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    barrier = new AgentActionBarrier(store);
  });

  it('admits agent actions when owner is agent', async () => {
    const admission = await barrier.admit();
    expect(admission).not.toBeNull();
    admission?.release();
  });

  it('rejects admission when owner is human (fail-closed)', async () => {
    await store.setOwner('default', 'human');
    const admitted = await barrier.admit();
    expect(admitted).toBeNull();
  });

  it('drain resolves immediately when no actions are in flight', async () => {
    await expect(barrier.drain()).resolves.toBeUndefined();
  });

  it('drain waits for in-flight actions to release before resolving', async () => {
    const admission = await barrier.admit();
    expect(admission).not.toBeNull();
    let drained = false;
    const drainPromise = barrier.drain().then(() => {
      drained = true;
    });

    expect(drained).toBe(false);
    admission?.release();
    await drainPromise;
    expect(drained).toBe(true);
  });

  it('drain waits for multiple in-flight actions', async () => {
    const first = await barrier.admit();
    const second = await barrier.admit();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    let drained = false;
    const drainPromise = barrier.drain().then(() => {
      drained = true;
    });

    first?.release();
    expect(drained).toBe(false);
    second?.release();
    await drainPromise;
    expect(drained).toBe(true);
  });
});

describe('AgentTurnControl — denial circuit breaker', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store, { denialBreakerThreshold: 3 });
  });

  it('returns approved with receipt on first approval', async () => {
    const action = makeAction();
    const control2 = new AgentTurnControl(store);

      const promise = control2.submitForApproval(action, 'session-1');
      const approvalId = await waitForPendingApproval(store, 'session-1');
    await store.recordDecision(approvalId, 'approved', 'human');
    const result = await promise;

    expect(result.decision).toBe('approved');
    expect(result.receipt).not.toBeNull();
    expect(result.receipt?.signature).toBeTruthy();
    expect(result.circuitBreakerTripped).toBeUndefined();
  });

  it('accumulates denials and trips the circuit breaker at the 3rd consecutive rejection', async () => {
    const action = makeAction();

    for (let round = 1; round <= 3; round += 1) {
        const promise = control.submitForApproval(action, 'session-cb');
        const approvalId = await waitForPendingApproval(store, 'session-cb');
      await store.recordDecision(approvalId, 'rejected', 'guardian-llm');
      const result = await promise;

      expect(result.decision).toBe('rejected');
      expect(result.denialCount).toBe(round);
      expect(result.circuitBreakerTripped).toBe(round >= 3);
    }
  });

  it('resets the denial tally after a successful approval', async () => {
    const action = makeAction();

    for (let round = 1; round <= 2; round += 1) {
        const promise = control.submitForApproval(action, 'session-reset');
        const approvalId = await waitForPendingApproval(store, 'session-reset');
      await store.recordDecision(approvalId, 'rejected', 'guardian-llm');
      const result = await promise;
      expect(result.denialCount).toBe(round);
    }

      const approvePromise = control.submitForApproval(action, 'session-reset');
      const approvalId = await waitForPendingApproval(store, 'session-reset');
    await store.recordDecision(approvalId, 'approved', 'human');
    const approvedResult = await approvePromise;
    expect(approvedResult.decision).toBe('approved');
    expect(approvedResult.circuitBreakerTripped).toBeUndefined();

    expect(await store.getDenialCount('session-reset')).toBe(0);
  });
});

describe('AgentTurnControl — timeout fail-closed', () => {
  it('returns timeout decision when approval exceeds the configured deadline', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { approvalTimeoutMs: 50 });
    const action = makeAction();

    const promise = control.submitForApproval(action, 'session-timeout');
      await waitForPendingApproval(store, 'session-timeout');
    const result = await promise;

    expect(result.decision).toBe('timeout');
    expect(result.receipt).toBeNull();
  });
});

describe('AgentTurnControl — takeWheel and handBack', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store);
  });

  it('takeWheel transfers ownership to shadow mode and bumps generation', async () => {
    const genBefore = await store.getGeneration('default');
    const result = await control.takeWheel();

    expect(result.generation).toBe(genBefore + 1);
    expect(result.owner).toBe('shadow');
    expect(await store.getOwner('default')).toBe('shadow');
  });

  it('takeWheel with shadow disabled transfers ownership to human (hard freeze)', async () => {
    const result = await control.takeWheel({ shadow: false });
    expect(result.owner).toBe('human');
    expect(await store.getOwner('default')).toBe('human');
  });

  it('handBack transfers ownership back to agent and bumps generation', async () => {
    await control.takeWheel();
    const genAfterTake = await store.getGeneration('default');
    const result = await control.handBack('human created a file');

    expect(result.generation).toBe(genAfterTake + 1);
    expect(result.humanDiffSummary).toBe('human created a file');
    expect(await store.getOwner('default')).toBe('agent');
  });

  it('barrier rejects agent actions while human is driving after takeWheel', async () => {
    await control.takeWheel();
    const admitted = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(admitted).toBeNull();
  });

  it('barrier admits agent actions after handBack', async () => {
    await control.takeWheel();
    await control.handBack();
    const admission = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(admission).not.toBeNull();
    admission?.release();
  });
});

describe('ApprovalSigner', () => {
  it('signs and verifies a receipt positively', () => {
    const signer = new ApprovalSigner();
    const signature = signer.sign('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z');
    const valid = signer.verify('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z', signature);
    expect(valid).toBe(true);
  });

  it('rejects a tampered decision (payload modified)', () => {
    const signer = new ApprovalSigner();
    const signature = signer.sign('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z');
    const valid = signer.verify('apr_1', 'digest_abc', 'rejected', '2026-01-01T00:00:00Z', signature);
    expect(valid).toBe(false);
  });

  it('rejects a modified digest', () => {
    const signer = new ApprovalSigner();
    const signature = signer.sign('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z');
    const valid = signer.verify('apr_1', 'digest_XXXX', 'approved', '2026-01-01T00:00:00Z', signature);
    expect(valid).toBe(false);
  });

  it('rejects a signature from a different signer', () => {
    const signer1 = new ApprovalSigner();
    const signer2 = new ApprovalSigner();
    const signature = signer1.sign('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z');
    const valid = signer2.verify('apr_1', 'digest_abc', 'approved', '2026-01-01T00:00:00Z', signature);
    expect(valid).toBe(false);
  });
});

describe('SqliteTurnControlStore', () => {
  let store: SqliteTurnControlStore;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
  });

  it('defaults owner to agent and generation to 0 for unknown sessions', async () => {
    expect(await store.getOwner('unknown-session')).toBe('agent');
    expect(await store.getGeneration('unknown-session')).toBe(0);
  });

  it('persists ownership across reads', async () => {
    await store.setOwner('session-a', 'human');
    expect(await store.getOwner('session-a')).toBe('human');
    expect(await store.getOwner('session-b')).toBe('agent');
  });

  it('tracks generation monotonically per session', async () => {
    const gen1 = await store.incrementGeneration('session-gen');
    const gen2 = await store.incrementGeneration('session-gen');
    expect(gen2).toBe(gen1 + 1);
    expect(await store.getGeneration('session-gen')).toBe(gen2);
  });

  it('inserts and consumes approval requests with digest matching', async () => {
    const action: AgentActionDescriptor = { ...makeAction(), actionDigest: 'digest-store-1' };
    const approvalId = await store.insertApprovalRequest('session-store', action);

    await store.recordDecision(approvalId, 'approved', 'human');
    const consumed = await store.consumeApproval(approvalId, action.actionDigest);

    expect(consumed).not.toBeNull();
    expect(consumed?.decision).toBe('approved');
    expect(consumed?.decidedBy).toBe('human');
  });

  it('rejects consumption when the action digest does not match (anti-stale)', async () => {
    const action: AgentActionDescriptor = { ...makeAction(), actionDigest: 'digest-store-2' };
    const approvalId = await store.insertApprovalRequest('session-store', action);
    await store.recordDecision(approvalId, 'approved', 'human');

    const consumed = await store.consumeApproval(approvalId, 'wrong-digest');
    expect(consumed).toBeNull();
  });

  it('prevents double consumption of the same approval (one-time read)', async () => {
    const action: AgentActionDescriptor = { ...makeAction(), actionDigest: 'digest-store-3' };
    const approvalId = await store.insertApprovalRequest('session-store', action);
    await store.recordDecision(approvalId, 'approved', 'human');

    const first = await store.consumeApproval(approvalId, action.actionDigest);
    expect(first).not.toBeNull();

    const second = await store.consumeApproval(approvalId, action.actionDigest);
    expect(second).toBeNull();
  });

  it('tracks denial count per session independently', async () => {
    await store.recordDenial('session-x');
    await store.recordDenial('session-x');
    await store.recordDenial('session-y');

    expect(await store.getDenialCount('session-x')).toBe(2);
    expect(await store.getDenialCount('session-y')).toBe(1);
  });

  it('resets denials for a session', async () => {
    await store.recordDenial('session-reset');
    await store.recordDenial('session-reset');
    await store.resetDenials('session-reset');
    expect(await store.getDenialCount('session-reset')).toBe(0);
  });

  it('recordDecision throws for unknown approval ids', async () => {
    await expect(store.recordDecision('apr_unknown', 'approved', 'human'))
      .rejects.toThrow('not found or already decided');
  });
});

describe('Take the Wheel — active preemption with hierarchical AbortControllers', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store);
  });

  it('aborts matching in-flight actions within 10ms with reason preempted_by_human', async () => {
    const admission = await control.barrier.admit('default', { toolName: 'docker:build', surface: 'terminal' });
    expect(admission).not.toBeNull();

    const t0 = performance.now();
    let abortElapsed = -1;
    let abortReason = '';
    admission?.signal.addEventListener('abort', () => {
      abortElapsed = performance.now() - t0;
      abortReason = String(admission.signal.reason);
    });

    const result = await control.takeWheel({ scope: 'docker:*', reason: 'takeover docker' });

    expect(abortElapsed).toBeGreaterThanOrEqual(0);
    expect(abortElapsed).toBeLessThan(10);
    expect(abortReason).toBe('preempted_by_human');
    expect(admission?.signal.aborted).toBe(true);
    expect(result.preemptedCount).toBe(1);
    expect(result.scopes).toEqual(['docker:*']);
  });

  it('does not abort in-flight actions outside the intercepted scope', async () => {
    const docker = await control.barrier.admit('default', { toolName: 'docker:build', surface: 'terminal' });
    const shell = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(docker).not.toBeNull();
    expect(shell).not.toBeNull();

    const result = await control.takeWheel({ scope: 'docker:*' });

    expect(result.preemptedCount).toBe(1);
    expect(docker?.signal.aborted).toBe(true);
    expect(shell?.signal.aborted).toBe(false);
    shell?.release();
    await expect(control.barrier.drain()).resolves.toBeUndefined();
  });

  it('default scope all aborts every in-flight action (full takeover)', async () => {
    const first = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    const second = await control.barrier.admit('default', { toolName: 'database:migrate', surface: 'filesystem' });
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    const result = await control.takeWheel();

    expect(result.preemptedCount).toBe(2);
    expect(first?.signal.aborted).toBe(true);
    expect(second?.signal.aborted).toBe(true);
    expect(result.scopes).toEqual(['all']);
  });

  it('commits targeted run cancellation before local preemption', async () => {
    const order: string[] = [];
    const cancelRun = jest.fn(async () => {
      order.push('durable-cancel');
      return { outcome: 'cancelled' as const, error: null };
    });
    control.setRunCancellation(cancelRun);
    jest.spyOn(control.barrier, 'preempt').mockImplementation(() => {
      order.push('local-preempt');
      return 0;
    });

    await control.takeWheel({
      runId: 'run-durable-takeover',
      reason: 'operator takeover',
    });

    expect(order).toEqual(['durable-cancel', 'local-preempt']);
    expect(cancelRun).toHaveBeenCalledWith({
      runId: 'run-durable-takeover',
      reason: 'operator takeover',
      requestedBy: 'human-operator',
    });
  });

  it('does not preempt locally when durable cancellation conflicts', async () => {
    control.setRunCancellation(async () => ({ outcome: 'conflict', error: 'stale run authority' }));
    const preempt = jest.spyOn(control.barrier, 'preempt');

    await expect(control.takeWheel({ runId: 'run-conflict' })).rejects.toThrow('stale run authority');
    expect(preempt).not.toHaveBeenCalled();
  });

  it('compensates effects without changing the terminal run decision', async () => {
    let terminalStatus = 'running';
    const compensator = new ActionCompensator();
    const compensateLast = jest.spyOn(compensator, 'compensateLast').mockImplementation(async () => {
      expect(terminalStatus).toBe('cancelled');
      return {
        record: {
          sessionId: 'default',
          kind: 'modify',
          absolutePath: 'C:/workspace/result.txt',
          snapshot: { existed: true, isDirectory: false, content: Buffer.from('before') },
          recordedAt: '2026-04-26T14:00:00.000Z',
        },
        action: 'restored-content',
      };
    });
    const controlWithCompensation = new AgentTurnControl(store, {
      compensator,
      cancelRun: async () => {
        terminalStatus = 'cancelled';
        return { outcome: 'cancelled', error: null };
      },
    });

    await controlWithCompensation.takeWheel({
      runId: 'run-compensated',
      rollbackLastAction: true,
    });

    expect(compensateLast).toHaveBeenCalledWith('default');
    expect(terminalStatus).toBe('cancelled');
  });

  it('records the takeover on the event bus with reason and preempted count', async () => {
    const bus = control.eventBus;
    await control.barrier.admit('default', { toolName: 'git:push', surface: 'terminal' });
    await control.takeWheel({ scope: 'git:push', reason: 'guardian review', traceId: 'tr-1', runId: 'run-1' });

    const events = bus.getEventsAfter('default', 0);
    const taken = events.find((event) => event.type === AgentControlEventTypes.TurnTaken);
    expect(taken).toBeDefined();
    expect(taken?.payload).toEqual({
      owner: 'shadow',
      scopes: ['git:push'],
      reason: 'guardian review',
      preemptedCount: 1,
    });
    expect(taken?.traceId).toBe('tr-1');
    expect(taken?.runId).toBe('run-1');
  });
});

describe('Take the Wheel — dynamic agnostic scoping', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store);
  });

  it('blocks the target tool namespace while unrelated tools keep flowing', async () => {
    await control.takeWheel({ scope: 'docker:*' });

    const blocked = await control.barrier.admit('default', { toolName: 'docker:build', surface: 'terminal' });
    expect(blocked).toBeNull();

    const unrelated = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'terminal' });
    expect(unrelated).not.toBeNull();
    unrelated?.release();
  });

  it('matches exact tool ids, bare namespaces and surface presets distinctly', async () => {
    await control.takeWheel({ scope: ['git:push', 'database', 'terminal'] });

    // 'git:push' is exact: git:commit is NOT intercepted (canvas surface also
    // avoids the 'terminal' preset).
    expect(await control.barrier.admit('default', { toolName: 'git:push', surface: 'canvas' })).toBeNull();
    const gitCommit = await control.barrier.admit('default', { toolName: 'git:commit', surface: 'canvas' });
    expect(gitCommit).not.toBeNull();
    gitCommit?.release();

    // 'database' is a bare namespace: database:* children are intercepted.
    expect(await control.barrier.admit('default', { toolName: 'database:migrate', surface: 'filesystem' })).toBeNull();
    const shell = await control.barrier.admit('default', { toolName: 'shell_exec', surface: 'canvas' });
    expect(shell).not.toBeNull();
    shell?.release();

    // 'terminal' is a surface preset: any tool on the terminal surface is intercepted.
    expect(await control.barrier.admit('default', { toolName: 'any_tool', surface: 'terminal' })).toBeNull();
  });

  it('admits human commands during the takeover regardless of scope', async () => {
    await control.takeWheel({ scope: 'docker:*' });
    await expect(control.barrier.admitHumanCommand('default', { toolName: 'docker:build', surface: 'terminal' }))
      .resolves.toBe(true);
  });

  it('refuses human commands while the agent holds the wheel', async () => {
    await expect(control.barrier.admitHumanCommand('default', { toolName: 'docker:build', surface: 'terminal' }))
      .resolves.toBe(false);
  });

  it('restores full agent autonomy after handBack (scope cleared)', async () => {
    await control.takeWheel({ scope: 'git:push' });
    expect(await control.barrier.admit('default', { toolName: 'git:push', surface: 'terminal' })).toBeNull();

    await control.handBack();
    const restored = await control.barrier.admit('default', { toolName: 'git:push', surface: 'terminal' });
    expect(restored).not.toBeNull();
    restored?.release();
  });
});

describe('Take the Wheel — shadow mode audit trail', () => {
  let store: SqliteTurnControlStore;
  let control: AgentTurnControl;

  beforeEach(() => {
    store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    control = new AgentTurnControl(store);
  });

  it('records admitted human commands as shadow audit events for the semantic graph', async () => {
    await control.takeWheel({ scope: 'docker:*' });

    const admitted = await control.barrier.admitHumanCommand('default', { toolName: 'docker:build', surface: 'terminal' });
    expect(admitted).toBe(true);

    const auditEvents = control.eventBus
      .getEventsAfter('default', 0)
      .filter((event) => event.type === AgentControlEventTypes.ShadowActionObserved);
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]?.payload).toMatchObject({ toolName: 'docker:build', surface: 'terminal' });
  });

  it('does not record shadow audit events when shadow mode is disabled', async () => {
    await control.takeWheel({ scope: 'docker:*', shadow: false });

    const admitted = await control.barrier.admitHumanCommand('default', { toolName: 'docker:build', surface: 'terminal' });
    expect(admitted).toBe(true);

    const auditEvents = control.eventBus
      .getEventsAfter('default', 0)
      .filter((event) => event.type === AgentControlEventTypes.ShadowActionObserved);
    expect(auditEvents).toHaveLength(0);
  });

  it('does not record shadow audit when the agent itself holds the wheel', async () => {
    const admitted = await control.barrier.admitHumanCommand('default', { toolName: 'docker:build', surface: 'terminal' });
    expect(admitted).toBe(false);
    expect(control.eventBus.getEventsAfter('default', 0)).toHaveLength(0);
  });
});

describe('AgentControlEventBus — event sourcing guarantees', () => {
  it('assigns gap-free monotonic sequenceIds and timestamps per session', () => {
    const bus = new AgentControlEventBus();
    const first = bus.dispatch('session-1', { type: 'a' });
    const second = bus.dispatch('session-1', { type: 'b' });
    const third = bus.dispatch('session-1', { type: 'c' });

    expect(first.sequenceId).toBe(1);
    expect(second.sequenceId).toBe(2);
    expect(third.sequenceId).toBe(3);
    for (const envelope of [first, second, third]) {
      expect(typeof envelope.timestamp).toBe('number');
      expect(envelope.timestamp).toBeLessThanOrEqual(Date.now());
    }
  });

  it('propagates traceId, runId and causalParentId with deterministic defaults', () => {
    const bus = new AgentControlEventBus();
    const plain = bus.dispatch('session-t', { type: 'plain' });
    expect(plain.traceId).toBe('trace-session-t');
    expect(plain.runId).toBe('unattributed');
    expect(plain.causalParentId).toBeUndefined();

    const traced = bus.dispatch('session-t', {
      type: 'traced',
      traceId: 'trace-42',
      runId: 'run-42',
      causalParentId: 'evt-parent',
    });
    expect(traced.traceId).toBe('trace-42');
    expect(traced.runId).toBe('run-42');
    expect(traced.causalParentId).toBe('evt-parent');
  });

  it('discards the oldest events FIFO after 500 events and keeps the newest window', () => {
    const bus = new AgentControlEventBus();
    for (let index = 1; index <= 520; index += 1) {
      bus.dispatch('session-ring', { type: 'tick', payload: { index } });
    }

    expect(bus.size('session-ring')).toBe(500);
    const window = bus.getEventsAfter('session-ring', 0);
    expect(window).toHaveLength(500);
    expect(window[0]?.sequenceId).toBe(21);
    expect(window[window.length - 1]?.sequenceId).toBe(520);
  });

  it('replays events after a cursor for disconnected clients', () => {
    const bus = new AgentControlEventBus();
    for (let index = 1; index <= 10; index += 1) {
      bus.dispatch('session-replay', { type: 'tick' });
    }

    const replayed = bus.getEventsAfter('session-replay', 7);
    expect(replayed.map((event) => event.sequenceId)).toEqual([8, 9, 10]);
    expect(bus.getEventsAfter('session-replay', 10)).toEqual([]);
  });

  it('notifies live subscribers and stops after unsubscribe', () => {
    const bus = new AgentControlEventBus();
    const received: string[] = [];
    const unsubscribe = bus.subscribe((envelope) => received.push(envelope.type));

    bus.dispatch('session-sub', { type: 'first' });
    unsubscribe();
    bus.dispatch('session-sub', { type: 'second' });

    expect(received).toEqual(['first']);
  });

  it('keeps sequences and rings isolated per session', () => {
    const bus = new AgentControlEventBus();
    bus.dispatch('session-a', { type: 'a1' });
    bus.dispatch('session-b', { type: 'b1' });
    bus.dispatch('session-b', { type: 'b2' });

    expect(bus.latestSequence('session-a')).toBe(1);
    expect(bus.latestSequence('session-b')).toBe(2);
    expect(bus.getEventsAfter('session-a', 0)).toHaveLength(1);
    expect(bus.getEventsAfter('session-b', 0)).toHaveLength(2);
  });
});

/**
 * Waits for a pending approval to appear in the store (the AgentTurnControl
 * inserts it asynchronously). Returns the approval_id.
 */
async function waitForPendingApproval(store: SqliteTurnControlStore, sessionId: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const approvalId = store.getPendingApprovalId(sessionId);
    if (approvalId) return approvalId;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`waitForPendingApproval: no pending approval found for session "${sessionId}"`);
}
