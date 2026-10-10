/**
 * AgentTurnControl unit tests — validates the Take the Wheel v2 subdomain:
 * mutual exclusion (ActionBarrier), denial circuit breaker (denial_tally),
 * Ed25519 cryptographic receipts, timeout fail-closed, and SQLite
 * persistence. All tests run against in-memory SQLite for isolation.
 */

import { beforeEach, describe, expect, it } from '@jest/globals';
import { AgentActionBarrier } from '../../../src/domain/agent-control/AgentActionBarrier.js';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { ApprovalSigner } from '../../../src/domain/agent-control/ApprovalSigner.js';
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
    const admitted = await barrier.admit();
    expect(admitted).toBe(true);
    barrier.release();
  });

  it('rejects admission when owner is human (fail-closed)', async () => {
    await store.setOwner('default', 'human');
    const admitted = await barrier.admit();
    expect(admitted).toBe(false);
  });

  it('drain resolves immediately when no actions are in flight', async () => {
    await expect(barrier.drain()).resolves.toBeUndefined();
  });

  it('drain waits for in-flight actions to release before resolving', async () => {
    await barrier.admit();
    let drained = false;
    const drainPromise = barrier.drain().then(() => {
      drained = true;
    });

    expect(drained).toBe(false);
    barrier.release();
    await drainPromise;
    expect(drained).toBe(true);
  });

  it('drain waits for multiple in-flight actions', async () => {
    await barrier.admit();
    await barrier.admit();
    let drained = false;
    const drainPromise = barrier.drain().then(() => {
      drained = true;
    });

    barrier.release();
    expect(drained).toBe(false);
    barrier.release();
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

  it('takeWheel transfers ownership to human and bumps generation', async () => {
    const genBefore = await store.getGeneration('default');
    const result = await control.takeWheel();

    expect(result.generation).toBe(genBefore + 1);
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
    const admitted = await control.barrier.admit();
    expect(admitted).toBe(false);
  });

  it('barrier admits agent actions after handBack', async () => {
    await control.takeWheel();
    await control.handBack();
    const admitted = await control.barrier.admit();
    expect(admitted).toBe(true);
    control.barrier.release();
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
