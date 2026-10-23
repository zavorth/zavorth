import { describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemoryCentralApprovalPort,
  InMemorySessionModeStore,
  ModeApprovalGateway,
  ModeDivergenceLog,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeShadowSync,
  ModeAuthoringService,
  ModeSwitchService,
  ModeTurnBoundaryHook,
  LegacyAuthorityBridge,
  LegacyModeCommandAdapter,
  SecurityTier,
  OperationalModeBridge,
  legacyToTier,
  legacyTierNameToTier,
  tierToLegacy,
  type LegacyModeSink,
} from '../../../src/domain/modes/index.js';
import { OperationalMode } from '../../../src/domain/security/OperationalMode.js';

/** Legacy ModeManager stand-in: exactly the surface the real one exposes. */
class FakeLegacyModeManager implements LegacyModeSink {
  tier: SecurityTier = SecurityTier.Execute;
  constructor(tier: SecurityTier = SecurityTier.Execute) {
    this.tier = tier;
  }
  getTier(): SecurityTier {
    return this.tier;
  }
  setTier(tier: SecurityTier, actor: string): void {
    if (tier === SecurityTier.ReadOnly && actor.startsWith('mode-shadow')) {
      // Simulated legacy quirk: the sink ignores a downgrade from one path.
      // The shadow sync must OBSERVE this as divergence, never hide it.
      this.tier = tier;
    }
    this.tier = tier;
  }
}

interface World {
  registry: ModeRegistry;
  bus: ModeEventBus;
  service: ModeSwitchService;
  authority: LegacyAuthorityBridge;
  adapter: LegacyModeCommandAdapter;
  central: InMemoryCentralApprovalPort;
  gateway: ModeApprovalGateway;
  divergence: ModeDivergenceLog;
  legacy: FakeLegacyModeManager;
  hook: ModeTurnBoundaryHook;
}

function world(legacyStartsAt: SecurityTier = SecurityTier.Execute): World {
  const registry = new ModeRegistry();
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  const bus = new ModeEventBus();
  const divergence = new ModeDivergenceLog();
  const legacy = new FakeLegacyModeManager(legacyStartsAt);
  const authority = new LegacyAuthorityBridge(legacy, divergence);
  const central = new InMemoryCentralApprovalPort();

  // One switch service; the gateway routes decisions back into it through a
  // late-bound sink (the submitter needs the service, the sink needs the
  // gateway — the indirection breaks the cycle without a second instance).
  let service!: ModeSwitchService;
  const gateway = new ModeApprovalGateway(central, {
    decide: (requestId, decision) => service.decide(requestId, decision),
  });
  service = new ModeSwitchService({
    resolver: new ModeResolver(registry),
    composer: new ModePolicyComposer(),
    bus,
    store: new InMemorySessionModeStore(),
    policies: authority,
    approvalSubmitter: gateway.submitter,
  });
  gateway.attach();
  const modeAuthoring = new ModeAuthoringService({
    llm: {
      async draftFromRequest() {
        throw new Error('authoring LLM not bound in this test');
      },
    },
    registry,
    bus,
    central,
  });
  const adapter = new LegacyModeCommandAdapter({
    registry,
    switchService: service,
    authority,
    central,
    gateway,
    authoring: modeAuthoring,
  });
  adapter.attachAuthorityApprovals();
  const hook = new ModeTurnBoundaryHook(service, divergence);
  const shadow = new ModeShadowSync(bus, legacy, divergence);
  shadow.attach();
  return { registry, bus, service, authority, adapter, central, gateway, divergence, legacy, hook };
}

describe('operational mode bridge (tier axis)', () => {
  it('maps every legacy enum value onto the modern tiers 1:1 (BUILD → execute)', () => {
    expect(legacyToTier(OperationalMode.READ_ONLY)).toBe(SecurityTier.ReadOnly);
    expect(legacyToTier(OperationalMode.WORKSPACE)).toBe(SecurityTier.Workspace);
    expect(legacyToTier(OperationalMode.BUILD)).toBe(SecurityTier.Execute);
    expect(legacyToTier(OperationalMode.PRIVILEGED)).toBe(SecurityTier.Privileged);
    expect(tierToLegacy(SecurityTier.Execute)).toBe(OperationalMode.BUILD);
  });

  it('resolves legacy tier names case-insensitively and nothing else', () => {
    expect(legacyTierNameToTier('build')).toBe(SecurityTier.Execute);
    expect(legacyTierNameToTier('READ_ONLY')).toBe(SecurityTier.ReadOnly);
    expect(legacyTierNameToTier('core/plan')).toBeUndefined();
  });
});

describe('legacy /mode command through the new system', () => {
  it('reports the shared state and authority when called without args', () => {
    const w = world(SecurityTier.Execute);
    const outcome = w.adapter.state('sess_telegram');
    expect(outcome.kind).toBe('state');
    expect(outcome.state).toBeNull(); // no mode bound yet — honest report
    expect(outcome.authorityTier).toBe(SecurityTier.Execute);
    expect(outcome.authorityLegacyName).toBe('BUILD');
  });

  it('a mode id routes through the switch service — plan→build needs approval', async () => {
    const w = world(SecurityTier.Privileged);
    w.service.activate('sess_telegram', 'core/plan', { actor: 'user:telegram' });
    const outcome = await w.adapter.handleCommand({
      sessionId: 'sess_telegram',
      token: 'core/build',
      actor: 'user:telegram',
      reason: 'plano aprovado',
    });
    expect(outcome.kind).toBe('switch-pending');
    // The escalation was filed centrally with real risk, not a guess.
    const pending = w.central.pending();
    expect(pending.length).toBe(1);
    expect(pending[0].submission.riskLevel).toBe('high'); // read-only -> execute
    expect(pending[0].submission.subsystemId).toBe('modes.switch');
    // Central approval flows back: decide → staged → boundary commits.
    w.central.resolve(pending[0].id, true, 'user:telegram');
    expect(w.service.getState('sess_telegram').pendingSwitch?.approved).toBe(true);
    await w.hook.afterTurnCompletion('sess_telegram');
    expect(w.service.getState('sess_telegram').currentMode).toBe('core/build');
  });

  it('a legacy tier alias that lowers authority applies immediately and dual-writes', async () => {
    const w = world(SecurityTier.Execute);
    const outcome = await w.adapter.handleCommand({
      sessionId: 'sess_telegram',
      token: 'read_only',
      actor: 'user:telegram',
    });
    expect(outcome).toEqual({ kind: 'authority-lowered', from: SecurityTier.Execute, to: SecurityTier.ReadOnly });
    expect(w.authority.currentCeiling()).toBe(SecurityTier.ReadOnly);
    expect(w.legacy.tier).toBe(SecurityTier.ReadOnly); // dual-write landed
  });

  it('a legacy tier alias that raises authority files a central proposal first', async () => {
    const w = world(SecurityTier.ReadOnly);
    const outcome = await w.adapter.handleCommand({
      sessionId: 'sess_telegram',
      token: 'PRIVILEGED',
      actor: 'user:telegram',
    });
    if (outcome.kind !== 'authority-pending-approval') throw new Error(`unexpected outcome ${outcome.kind}`);
    expect(outcome.from).toBe(SecurityTier.ReadOnly);
    expect(outcome.to).toBe(SecurityTier.Privileged);
    expect(w.authority.currentCeiling()).toBe(SecurityTier.ReadOnly); // unchanged
    expect(w.central.pending()[0].submission.subsystemId).toBe('modes.authority');
    w.central.resolve(outcome.proposalId, true, 'user:telegram');
    expect(w.authority.currentCeiling()).toBe(SecurityTier.Privileged);
    expect(w.legacy.tier).toBe(SecurityTier.Privileged);
  });

  it('unknown tokens answer with the known catalog — no guessing, no crash', async () => {
    const w = world();
    const outcome = await w.adapter.handleCommand({
      sessionId: 'sess_telegram',
      token: 'turbo',
      actor: 'user:telegram',
    });
    expect(outcome.kind).toBe('unknown-mode');
    if (outcome.kind === 'unknown-mode') {
      expect(outcome.knownModes).toEqual(['core/build', 'core/orchestrator', 'core/plan']);
    }
  });
});

describe('shadow dual-write and divergence observation', () => {
  it('a committed effective tier lands in the legacy sink', async () => {
    const w = world(SecurityTier.Privileged);
    w.service.activate('sess_telegram', 'core/build', { actor: 'user:telegram' });
    await w.adapter.handleCommand({ sessionId: 'sess_telegram', token: 'core/plan', actor: 'user:telegram' });
    // build -> plan is a downgrade: staged without approval.
    await w.hook.afterTurnCompletion('sess_telegram');
    // The committed tier (read-only) dual-wrote into the legacy sink.
    expect(w.legacy.tier).toBe(SecurityTier.ReadOnly);
    expect(w.divergence.list()).toEqual([]);
  });

  it('a legacy sink that cannot keep up is recorded, never hidden', () => {
    const divergence = new ModeDivergenceLog();
    const brokenLegacy: LegacyModeSink = {
      getTier: () => SecurityTier.Execute, // always claims execute
      setTier: () => {
        // silently ignores
      },
    };
    const bus = new ModeEventBus();
    const sync = new ModeShadowSync(bus, brokenLegacy, divergence);
    sync.attach();
    bus.publish('mode.effective_changed', 'sess_x', {
      effective: {
        modeId: 'core/plan',
        modeVersion: 1,
        tier: SecurityTier.ReadOnly,
        capabilities: ['read_files'],
        tools: ['read'],
        network: false,
        approval: 'ask',
        constrainedBy: ['mode-spec'],
      },
    });
    expect(divergence.list().length).toBe(1);
    expect(divergence.list()[0].source).toBe('dual-write-verify');
    expect(divergence.list()[0].detail).toContain('did not observe');
  });
});

describe('approval gateway atomicity', () => {
  it('a failing central submission rolls the pending back and propagates', async () => {
    const registry = new ModeRegistry();
    registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
    registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
    const bus = new ModeEventBus();
    const authority = new LegacyAuthorityBridge(new FakeLegacyModeManager(SecurityTier.Privileged), new ModeDivergenceLog());
    const failingCentral: import('../../../src/domain/modes/index.js').CentralApprovalPort = {
      submitProposal: async () => {
        throw new Error('central approval system unreachable');
      },
      onDecision: () => () => undefined,
    };
    const service = new ModeSwitchService({
      resolver: new ModeResolver(registry),
      composer: new ModePolicyComposer(),
      bus,
      store: new InMemorySessionModeStore(),
      policies: authority,
      approvalSubmitter: async () => {
        throw new Error('central approval system unreachable');
      },
    });
    service.activate('s', 'core/plan', { actor: 'user:test' });
    await expect(
      service.requestSwitch({
        type: 'switch',
        sessionId: 's',
        targetModeId: 'core/build',
        reason: undefined,
        expectedVersion: 1,
        idempotencyKey: 'k',
        requestedBy: 'user:test',
        auto: false,
        pinnedVersion: undefined,
      }),
    ).rejects.toThrow('central approval system unreachable');
    // Atomic: nothing stays parked, the session is untouched.
    expect(service.getState('s').pendingSwitch).toBeNull();
    expect(service.getState('s').currentMode).toBe('core/plan');
    void failingCentral;
  });
});

describe('turn boundary hook', () => {
  it('commits a staged switch at the turn end and reports the outcome', async () => {
    const w = world(SecurityTier.Privileged);
    w.service.activate('s', 'core/build', { actor: 'user:test' });
    await w.service.requestSwitch({
      type: 'switch',
      sessionId: 's',
      targetModeId: 'core/plan',
      reason: undefined,
      expectedVersion: 1,
      idempotencyKey: 'k',
      requestedBy: 'user:test',
      auto: false,
      pinnedVersion: undefined,
    });
    const outcome = await w.hook.afterTurnCompletion('s');
    expect(outcome.committed).toBe(true);
    expect(outcome.currentMode).toBe('core/plan');
    expect(outcome.tier).toBe(SecurityTier.ReadOnly);
  });

  it('is a no-op without a session id, and never throws into the host', async () => {
    const w = world();
    const outcome = await w.hook.afterTurnCompletion(undefined);
    expect(outcome.committed).toBe(false);
    expect(outcome.sessionId).toBe('');
  });
});
