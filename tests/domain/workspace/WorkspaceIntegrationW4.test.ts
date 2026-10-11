/**
 * WorkspaceIntegrationW4 tests — validates the resilience closing layer
 * (Fase W4):
 *
 * - SandboxedPathEnforcer: edge interception for filesystem-touching tools
 *   (ephemeral structural block, unbound refusal, canonical containment and
 *   blocklist, escapes routed to the real barrier HITL with Ed25519-ready
 *   payloads or failing closed without an admitter).
 * - SqliteEventJournal: durable L2 persistence (WAL) with ordered cursor
 *   replay after instance disposal and sequenceId hydration across restarts.
 * - ActionCompensator + takeWheel({ rollbackLastAction }): atomic rollback
 *   of the last disk mutation (create removed, modify restored, delete
 *   recreated) with the compensating event published on the bus.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  SandboxedPathEnforcer,
  WorkspaceRegistry,
  boundBinding,
  ephemeralBinding,
} from '../../../src/domain/workspace/index.js';
import { AgentTurnControl, AgentControlEventTypes } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { SqliteEventJournal } from '../../../src/domain/agent-control/SqliteEventJournal.js';
import { ActionCompensator } from '../../../src/domain/agent-control/ActionCompensator.js';
import { WorkspaceCommandBarrierAdmitter } from '../../../src/domain/ecosystem/tools/workspace/WorkspaceCommandSessionGate.js';

let rootA = '';
let rootB = '';
let journalDbPath = '';

async function waitForPendingApproval(store: SqliteTurnControlStore, sessionId: string): Promise<string> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const approvalId = store.getPendingApprovalId(sessionId);
    if (approvalId) return approvalId;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no pending approval for session "${sessionId}"`);
}

beforeAll(async () => {
  rootA = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w4-a-'));
  rootB = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-w4-b-'));
  journalDbPath = path.join(os.tmpdir(), `zavorth-w4-journal-${Date.now().toString(36)}.db`);
  await fs.writeFile(path.join(rootA, 'a.txt'), 'alpha', 'utf8');
  await fs.writeFile(path.join(rootA, '.env'), 'TOP_SECRET=1', 'utf8');
  await fs.writeFile(path.join(rootB, 'b.txt'), 'beta', 'utf8');
});

afterAll(async () => {
  await fs.rm(rootA, { recursive: true, force: true });
  await fs.rm(rootB, { recursive: true, force: true });
  await fs.rm(journalDbPath, { force: true });
  await fs.rm(`${journalDbPath}-wal`, { force: true });
  await fs.rm(`${journalDbPath}-shm`, { force: true });
});

describe('W4 — SandboxedPathEnforcer edge interception', () => {
  it('structurally blocks ephemeral sessions (no disk I/O)', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-eph', ephemeralBinding());
    const enforcer = new SandboxedPathEnforcer({ registry });

    const verdict = await enforcer.evaluate('s-eph', 'write', 'out.txt');
    expect(verdict.verdict).toBe('BLOCKED_EPHEMERAL');
    if (verdict.verdict === 'BLOCKED_EPHEMERAL') {
      expect(verdict.reason).toContain('conversation-only');
    }
  });

  it('refuses unbound sessions without any cwd fallback', async () => {
    const enforcer = new SandboxedPathEnforcer({ registry: new WorkspaceRegistry() });
    const verdict = await enforcer.evaluate('s-nobody', 'read', 'a.txt');
    expect(verdict.verdict).toBe('BLOCKED_UNBOUND');
  });

  it('allows bound inside paths and resolves them under the root', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const enforcer = new SandboxedPathEnforcer({ registry });

    const verdict = await enforcer.evaluate('s-a', 'read', 'a.txt');
    expect(verdict.verdict).toBe('ALLOWED');
    if (verdict.verdict === 'ALLOWED') {
      expect(verdict.workspaceId).toBe('ws-a');
      expect(verdict.resolvedPath.toLowerCase().endsWith('a.txt')).toBe(true);
    }
  });

  it('enforces the canonical blocklist with rule ids', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const enforcer = new SandboxedPathEnforcer({ registry });

    const verdict = await enforcer.evaluate('s-a', 'read', '.env');
    expect(verdict.verdict).toBe('BLOCKED_BY_POLICY');
    if (verdict.verdict === 'BLOCKED_BY_POLICY') {
      expect(verdict.ruleId).toBe('sensitive.env');
    }
  });

  it('fails closed on escapes without an admitter', async () => {
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const enforcer = new SandboxedPathEnforcer({ registry });

    const verdict = await enforcer.evaluate('s-a', 'write', path.join(rootB, 'injected.txt'));
    expect(verdict.verdict).toBe('ESCAPE_BLOCKED');
    if (verdict.verdict === 'ESCAPE_BLOCKED') {
      expect(verdict.escape.approvalDescriptor.actionDigest).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('routes escapes through the real barrier and admits after human approval', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { approvalTimeoutMs: 15000 });
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const enforcer = new SandboxedPathEnforcer({
      registry,
      escapeAdmitter: new WorkspaceCommandBarrierAdmitter(control),
    });

    const verdictPromise = enforcer.evaluate('s-a', 'write', path.join(rootB, 'injected.txt'));
    const approvalId = await waitForPendingApproval(store, 's-a');
    await store.recordDecision(approvalId, 'approved', 'human');
    const verdict = await verdictPromise;

    expect(verdict.verdict).toBe('ESCAPE_ADMITTED');
    if (verdict.verdict === 'ESCAPE_ADMITTED') {
      expect(verdict.decision).toBe('approved');
      expect(verdict.escape.reason).toBe('ABSOLUTE_OUTSIDE');
    }
  });

  it('surfaces barrier rejections with the denial tally', async () => {
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { approvalTimeoutMs: 15000 });
    const registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    const enforcer = new SandboxedPathEnforcer({
      registry,
      escapeAdmitter: new WorkspaceCommandBarrierAdmitter(control),
    });

    const verdictPromise = enforcer.evaluate('s-a', 'write', path.join(rootB, 'injected.txt'));
    const approvalId = await waitForPendingApproval(store, 's-a');
    await store.recordDecision(approvalId, 'rejected', 'human');
    const verdict = await verdictPromise;

    expect(verdict.verdict).toBe('ESCAPE_ADMITTED');
    if (verdict.verdict === 'ESCAPE_ADMITTED') {
      expect(verdict.decision).toBe('rejected');
      expect(verdict.denialCount).toBe(1);
    }
  });
});

describe('W4 — SqliteEventJournal durable L2 persistence and replay', () => {
  it('persists dispatched events in WAL mode and replays after a full restart', async () => {
    const bus1 = new AgentControlEventBus();
    const journal1 = new SqliteEventJournal({ dbPath: journalDbPath });
    expect(journal1.journalMode()).toBe('wal');
    bus1.attachJournal(journal1);

    for (let index = 1; index <= 5; index += 1) {
      bus1.dispatch('session-j', { type: 'tick', payload: { index } });
    }
    expect(journal1.getEventsAfter('session-j', 0)).toHaveLength(5);
    journal1.close();

    // Restart: fresh bus + fresh journal over the same database file. The
    // in-memory L1 is empty; the durable L2 replays the history.
    const journal2 = new SqliteEventJournal({ dbPath: journalDbPath });
    const bus2 = new AgentControlEventBus();
    bus2.attachJournal(journal2);

    expect(bus2.getEventsAfter('session-j', 0)).toHaveLength(0);
    const replayed = journal2.getEventsAfter('session-j', 3);
    expect(replayed.map((event) => event.sequenceId)).toEqual([4, 5]);
    expect(replayed[0]?.payload).toEqual({ index: 4 });

    // SequenceId hydration: the next dispatch continues at 6 (no rewind,
    // no primary-key collision).
    bus2.dispatch('session-j', { type: 'tick', payload: { index: 6 } });
    expect(journal2.getEventsAfter('session-j', 5).map((event) => event.sequenceId)).toEqual([6]);
    expect(journal2.latestSequence('session-j')).toBe(6);
    journal2.close();
  });

  it('keeps per-session isolation in the durable layer', async () => {
    const bus = new AgentControlEventBus();
    const journal = new SqliteEventJournal({ dbPath: ':memory:' });
    bus.attachJournal(journal);

    bus.dispatch('session-x', { type: 'x-event' });
    bus.dispatch('session-y', { type: 'y-event' });
    bus.dispatch('session-y', { type: 'y-event-2' });

    expect(journal.getEventsAfter('session-x', 0)).toHaveLength(1);
    expect(journal.getEventsAfter('session-y', 0)).toHaveLength(2);
    expect(journal.latestSequence('session-y')).toBe(2);
    journal.close();
  });
});

describe('W4 — ActionCompensator atomic rollback via takeWheel', () => {
  it('removes an agent-created file on rollback (create compensation)', async () => {
    const compensator = new ActionCompensator();
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { compensator });
    const created = path.join(rootA, 'agent-created.txt');

    await compensator.capturePreMutation('s-a', 'create', created);
    await fs.writeFile(created, 'transient', 'utf8');
    let exists = true;
    try {
      await fs.access(created);
    } catch {
      exists = false;
    }
    expect(exists).toBe(true);

    const result = await control.takeWheel({ rollbackLastAction: true, sessionId: 's-a' });
    expect(result.rolledBackMutation?.kind).toBe('create');
    expect(result.rolledBackMutation?.absolutePath).toBe(path.resolve(created));
    expect(result.owner).toBe('shadow');

    exists = true;
    try {
      await fs.access(created);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });

  it('restores the pre-mutation content on rollback (modify compensation)', async () => {
    const compensator = new ActionCompensator();
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { compensator });
    const modified = path.join(rootA, 'notes.txt');
    await fs.writeFile(modified, 'v1', 'utf8');

    await compensator.capturePreMutation('s-a', 'modify', modified);
    await fs.writeFile(modified, 'v2-overwritten', 'utf8');
    const result = await control.takeWheel({ rollbackLastAction: true, sessionId: 's-a' });

    expect(result.rolledBackMutation?.kind).toBe('modify');
    expect(await fs.readFile(modified, 'utf8')).toBe('v1');
  });

  it('recreates a deleted file on rollback (delete compensation)', async () => {
    const compensator = new ActionCompensator();
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { compensator });
    const doomed = path.join(rootA, 'doomed.txt');
    await fs.writeFile(doomed, 'precious', 'utf8');

    await compensator.capturePreMutation('s-a', 'delete', doomed);
    await fs.unlink(doomed);
    const result = await control.takeWheel({ rollbackLastAction: true, sessionId: 's-a' });

    expect(result.rolledBackMutation?.kind).toBe('delete');
    expect(await fs.readFile(doomed, 'utf8')).toBe('precious');
  });

  it('fails closed when rollbackLastAction runs without a compensator', async () => {
    const control = new AgentTurnControl(new SqliteTurnControlStore({ dbPath: ':memory:' }));
    await expect(control.takeWheel({ rollbackLastAction: true }))
      .rejects.toThrow('requires a configured ActionCompensator');
  });

  it('returns a null rollback when the session has no recorded mutation', async () => {
    const control = new AgentTurnControl(
      new SqliteTurnControlStore({ dbPath: ':memory:' }),
      { compensator: new ActionCompensator() },
    );
    const result = await control.takeWheel({ rollbackLastAction: true, sessionId: 's-a' });
    expect(result.rolledBackMutation).toBeNull();
  });

  it('publishes the compensation event on the control event bus', async () => {
    const bus = new AgentControlEventBus();
    const compensator = new ActionCompensator();
    const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
    const control = new AgentTurnControl(store, { compensator, eventBus: bus });
    const created = path.join(rootA, 'evented.txt');

    await compensator.capturePreMutation('s-a', 'create', created);
    await fs.writeFile(created, 'temp', 'utf8');
    await control.takeWheel({ rollbackLastAction: true, sessionId: 's-a' });

    const events = bus.getEventsAfter('s-a', 0);
    const compensated = events.find((event) => event.type === AgentControlEventTypes.ActionCompensated);
    expect(compensated).toBeDefined();
    expect(compensated?.payload).toMatchObject({
      kind: 'create',
      absolutePath: path.resolve(created),
    });
  });
});
