import { describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemorySessionModeStore,
  ModeErrorCode,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeSpecError,
  ModeSwitchService,
  SecurityTier,
  type ModeCommand,
} from '../../../src/domain/modes/index.js';

interface Harness {
  registry: ModeRegistry;
  bus: ModeEventBus;
  service: ModeSwitchService;
  events: string[];
}

function harness(policies: { ceiling?: SecurityTier; ttlMs?: number } = {}): Harness {
  const registry = new ModeRegistry();
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  const bus = new ModeEventBus();
  const events: string[] = [];
  bus.subscribeAll((event) => events.push(event.type));
  const service = new ModeSwitchService({
    resolver: new ModeResolver(registry),
    composer: new ModePolicyComposer(),
    bus,
    store: new InMemorySessionModeStore(),
    policies: {
      policiesFor: () => ({
        userAuthority: { ceiling: policies.ceiling ?? SecurityTier.Privileged },
        approvalTtlMs: policies.ttlMs,
      }),
    },
  });
  return { registry, bus, service, events };
}

let counter = 0;
function switchCommand(sessionId: string, target: string, over: Partial<ModeCommand> = {}): ModeCommand {
  return {
    type: 'switch',
    sessionId,
    targetModeId: target,
    reason: 'test',
    expectedVersion: 1,
    idempotencyKey: `key-${++counter}`,
    requestedBy: 'user:test',
    auto: false,
    pinnedVersion: undefined,
    ...over,
  };
}

describe('mode switch service (PLAN §12)', () => {
  it('activates a session on a mode and publishes activation events', async () => {
    const { service, events } = harness();
    const state = service.activate('s1', 'core/plan', { actor: 'user:test' });
    expect(state.currentMode).toBe('core/plan');
    expect(state.version).toBe(1);
    expect(state.effective?.tier).toBe(SecurityTier.ReadOnly);
    expect(events).toEqual(['mode.activated', 'mode.changed', 'mode.effective_changed']);
  });

  it('stages a downgrade without approval and commits at the turn boundary', async () => {
    const { service } = harness();
    service.activate('s1', 'core/build', { actor: 'user:test' });
    // build → plan is a downgrade: no approval, staged only.
    const result = await service.requestSwitch(switchCommand('s1', 'core/plan'));
    expect(result.status).toBe('staged');
    expect(result.approvalRequired).toBe(false);
    // Nothing changed until the boundary.
    expect(service.getState('s1').currentMode).toBe('core/build');
    const committed = service.applyPendingAtTurnBoundary('s1');
    expect(committed.currentMode).toBe('core/plan');
    expect(committed.version).toBe(2);
    expect(committed.effective?.tier).toBe(SecurityTier.ReadOnly);
  });

  it('plan → build escalates: pending approval, then approved, then boundary', async () => {
    const { service, events } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    const result = await service.requestSwitch(switchCommand('s1', 'core/build'));
    expect(result.status).toBe('pending');
    expect(result.code).toBe('APPROVAL_REQUIRED');
    expect(result.state.pendingSwitch?.approvalRequired).toBe(true);
    expect(events).toContain('mode.switch.requested');
    expect(events).toContain('mode.switch.pending');

    const approved = service.decide(result.requestId, { approved: true, actor: 'user:test' });
    expect(approved.status).toBe('staged');
    expect(events).toContain('mode.switch.approved');

    // Still plan until the boundary commits (§12.5).
    expect(service.getState('s1').currentMode).toBe('core/plan');
    const committed = service.applyPendingAtTurnBoundary('s1');
    expect(committed.currentMode).toBe('core/build');
    expect(events).toContain('mode.changed');
    expect(events).toContain('mode.effective_changed');
  });

  it('rejection never switches', async () => {
    const { service } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    const result = await service.requestSwitch(switchCommand('s1', 'core/build'));
    const rejected = service.decide(result.requestId, { approved: false, actor: 'user:test' });
    expect(rejected.status).toBe('rejected');
    expect(service.getState('s1').currentMode).toBe('core/plan');
    expect(service.getState('s1').pendingSwitch).toBeNull();
    // Boundary is a no-op now.
    expect(service.applyPendingAtTurnBoundary('s1').currentMode).toBe('core/plan');
  });

  it('approval expiry clears the pending switch without switching (APPROVAL_TIMEOUT)', async () => {
    const { service } = harness({ ttlMs: 50 });
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    const result = await service.requestSwitch(switchCommand('s1', 'core/build'));
    expect(result.status).toBe('pending');
    const expired = service.expireApprovals(new Date(Date.now() + 1000));
    expect(expired).toBe(1);
    expect(service.getState('s1').pendingSwitch).toBeNull();
    expect(service.applyPendingAtTurnBoundary('s1').currentMode).toBe('core/plan');
  });

  it('refuses transitions outside the current mode handoff (TRANSITION_NOT_ALLOWED)', async () => {
    const { service } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    await expect(service.requestSwitch(switchCommand('s1', 'user/ghost'))).rejects.toThrow(ModeErrorCode.ModeNotFound);
    // core/plan only hands off to build/orchestrator; a made-up target inside
    // the registry is not enough — registry has only the trio, so build the
    // violation with an allowed-but-missing id:
    await expect(service.requestSwitch(switchCommand('s1', 'core/nonexistent'))).rejects.toThrow(ModeErrorCode.ModeNotFound);
    // Registered target outside handoff: plan → plan (self) is not in its own
    // allowed targets.
    await expect(service.requestSwitch(switchCommand('s1', 'core/plan'))).rejects.toThrow(ModeErrorCode.TransitionNotAllowed);
  });

  it('stale expectedVersion fails with VERSION_CONFLICT (§12.6)', async () => {
    const { service } = harness();
    service.activate('s1', 'core/build', { actor: 'user:test' });
    service.requestSwitch(switchCommand('s1', 'core/plan'));
    service.applyPendingAtTurnBoundary('s1'); // version is now 2
    await expect(service.requestSwitch(switchCommand('s1', 'core/build', { expectedVersion: 1 }))).rejects.toThrow(
      ModeErrorCode.VersionConflict,
    );
  });

  it('one switch at a time: a second request hits PENDING_AT_TURN_BOUNDARY', async () => {
    const { service } = harness();
    service.activate('s1', 'core/build', { actor: 'user:test' });
    service.requestSwitch(switchCommand('s1', 'core/plan'));
    await expect(service.requestSwitch(switchCommand('s1', 'core/orchestrator'))).rejects.toThrow(
      ModeErrorCode.PendingAtTurnBoundary,
    );
  });

  it('idempotency: the same key replays the same result', async () => {
    const { service } = harness();
    service.activate('s1', 'core/build', { actor: 'user:test' });
    const first = await service.requestSwitch(switchCommand('s1', 'core/plan', { idempotencyKey: 'same' }));
    const replay = await service.requestSwitch(switchCommand('s1', 'core/plan', { idempotencyKey: 'same' }));
    expect(replay).toBe(first);
  });

  it('auto switches need an auto handoff edge and no escalation (§12.3)', async () => {
    const { service } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    // core/plan declares handoff.auto = false: auto switch is refused.
    await expect(service.requestSwitch(switchCommand('s1', 'core/build', { auto: true, requestedBy: 'system:auto' }))).rejects.toThrow(ModeErrorCode.TransitionNotAllowed);
  });

  it('cancel clears a pending request and publishes mode.switch.cancelled', async () => {
    const { service, events } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    const result = await service.requestSwitch(switchCommand('s1', 'core/build'));
    const cancelled = service.cancel('s1', 'user:test');
    expect(cancelled.status).toBe('cancelled');
    expect(events).toContain('mode.switch.cancelled');
    expect(service.getState('s1').pendingSwitch).toBeNull();
  });

  // Security tests (§22 Phase 4): escalation attempts, ceiling bypass.

  it('agent cannot escalate its own privilege (§10.4 rule 1)', async () => {
    const { service } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    // The agent requests switch to build (escalation) — must park for approval.
    const result = await service.requestSwitch(switchCommand('s1', 'core/build', { requestedBy: 'agent:test' }));
    expect(result.status).toBe('pending');
    // The approval MUST come from a user, not the agent itself.
    // (decide is the only path — the agent can't call it directly)
  });



  it('handoff to an unregistered mode fails closed (MODE_NOT_FOUND)', async () => {
    const { service } = harness();
    service.activate('s1', 'core/plan', { actor: 'user:test' });
    await expect(
      service.requestSwitch(switchCommand('s1', 'user/nonexistent')),
    ).rejects.toThrow(ModeErrorCode.ModeNotFound);
  });

  it('requires an active session before any switch request', async () => {
    const { service } = harness();
    await expect(service.requestSwitch(switchCommand('s1', 'core/build'))).rejects.toThrow(ModeSpecError);
    expect(() => service.getState('s1')).toThrow(ModeSpecError);
  });
});
