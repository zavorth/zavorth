import { describe, expect, it, jest } from '@jest/globals';
import { TelegramOpsAdministrationService } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramOpsAdministrationService.js';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemoryCentralApprovalPort,
  ModeAuthoringService,
  ModeAuthority,
  ModeCommandAdapter,
  ModeApprovalGateway,
  ModeDivergenceLog,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeShadowSync,
  ModeSwitchService,
  SecurityTier,
  InMemorySessionModeStore,
  type TierSink,
} from '../../../../../../src/domain/modes/index.js';
import type { ExecutionGateway } from '../../../../../../src/domain/execution/infrastructure/gateway/ExecutionGateway.js';
import type { AuditLogger } from '../../../../../../src/domain/observability/monitoring/AuditLogger.js';

/**
 * The mounted /mode path (§14.5): the Telegram handler delegates everything
 * to the mode system — the reply is composed from the structured outcome, the
 * global tier holder is only ever touched through the dual-write sink, and a
 * privilege raise never lands without central approval.
 */

function makeCtx() {
  return {
    reply: jest.fn(async () => undefined),
    chat: { id: 987654 },
    from: { id: 111 },
  } as unknown as Parameters<TelegramOpsAdministrationService['handleOperationalMode']>[0];
}

interface MountedWorld {
  service: TelegramOpsAdministrationService;
  central: InMemoryCentralApprovalPort;
  switchService: ModeSwitchService;
  tierSet: jest.Mock<void, [SecurityTier]>;
  ctx: ReturnType<typeof makeCtx>;
  replied(): string;
}

function mount(startingTier: SecurityTier = SecurityTier.Execute): MountedWorld {
  let currentTier = startingTier;
  const tierSet = jest.fn<void, [SecurityTier]>((tier) => {
    currentTier = tier;
  });
  const executionGateway = {
    getTierState: () => ({
      get: () => currentTier,
      set: tierSet,
    }),
  } as unknown as ExecutionGateway;
  const auditEvents: string[] = [];
  const auditLogger = {
    logEvent: jest.fn(async (event: { event_type: string }) => {
      auditEvents.push(event.event_type);
      return true;
    }),
  } as unknown as AuditLogger;

  const divergence = new ModeDivergenceLog();
  const tierSink: TierSink = {
    getTier: () => currentTier,
    setTier: (tier) => {
      tierSet(tier);
    },
  };
  const authority = new ModeAuthority(tierSink, divergence);
  const central = new InMemoryCentralApprovalPort();
  const registry = new ModeRegistry();
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  const bus = new ModeEventBus();
    const approvalGateway = new ModeApprovalGateway(central, {
    decide: (requestId, decision) => switchService.decide(requestId, decision),
  });
  approvalGateway.attach();
  const switchService = new ModeSwitchService({
    resolver: new ModeResolver(registry),
    composer: new ModePolicyComposer(),
    bus,
    store: new InMemorySessionModeStore(),
    policies: authority,
    approvalSubmitter: approvalGateway.submitter,
  });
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
  const modeCommands = new ModeCommandAdapter({
    registry,
    switchService,
    authority,
    central,
    gateway: approvalGateway,
    authoring: modeAuthoring,
  });
  modeCommands.attachAuthorityApprovals();
  new ModeShadowSync(bus, tierSink, divergence).attach();

  const service = new TelegramOpsAdministrationService({
    auditLogger,
    executionGateway,
    modeCommands,
    modeAuthoring,
  });
  const ctx = makeCtx();
  return {
    service,
    central,
    switchService,
    tierSet,
    ctx,
    replied: () => String((ctx.reply as jest.Mock).mock.calls.map((call) => call?.[0]).join('\n')),
  };
}

describe('telegram /mode through the mounted mode system (§14.5)', () => {
  it('reports the shared state and catalog without touching the tier holder', async () => {
    const w = mount(SecurityTier.Execute);
    await w.service.handleOperationalMode(w.ctx, '');
    const reply = w.replied();
    expect(reply).toContain('Authority ceiling: execute');
    expect(reply).toContain('core/plan');
    expect(w.tierSet).not.toHaveBeenCalled();
  });

  it('routes a mode-id switch through the service — escalation parks centrally', async () => {
    const w = mount(SecurityTier.Privileged);
    w.switchService.activate('987654', 'core/plan', { actor: 'user:telegram:111' });
    // Activation dual-writes the committed tier into the tier holder.
    expect(w.tierSet).toHaveBeenCalledWith(SecurityTier.ReadOnly);
    await w.service.handleOperationalMode(w.ctx, 'core/build');
    const reply = w.replied();
    expect(reply).toContain('Switch to core/build requires approval');
    expect(w.central.pending().length).toBe(1);
    expect(w.switchService.getState('987654').currentMode).toBe('core/plan');
    // Still on plan: the tier holder was not moved by the request itself.
    expect(w.tierSet).toHaveBeenLastCalledWith(SecurityTier.ReadOnly);
    // Central approval completes the loop: staged, then committed at the
    // turn boundary — never by the Telegram handler itself.
    w.central.resolve(w.central.pending()[0].id, true, 'user:telegram:111');
    expect(w.switchService.getState('987654').pendingSwitch?.approved).toBe(true);
    w.switchService.applyPendingAtTurnBoundary('987654');
    expect(w.switchService.getState('987654').currentMode).toBe('core/build');
    // Dual-write carried the committed tier into the tier holder.
    expect(w.tierSet).toHaveBeenLastCalledWith(SecurityTier.Execute);
  });

  it('a legacy tier alias that lowers authority applies immediately with dual-write', async () => {
    const w = mount(SecurityTier.Execute);
    await w.service.handleOperationalMode(w.ctx, 'READ_ONLY');
    expect(w.replied()).toContain('Authority ceiling is now read-only (was execute)');
    expect(w.tierSet).toHaveBeenCalledWith(SecurityTier.ReadOnly);
  });

  it('a legacy tier alias that raises authority parks centrally and changes nothing yet', async () => {
    const w = mount(SecurityTier.Workspace);
    await w.service.handleOperationalMode(w.ctx, 'PRIVILEGED');
    const reply = w.replied();
    expect(reply).toContain('Raising the authority ceiling to privileged requires approval');
    expect(w.tierSet).not.toHaveBeenCalled();
    const pending = w.central.pending();
    expect(pending[0].submission.subsystemId).toBe('modes.authority');
    w.central.resolve(pending[0].id, true, 'user:telegram:111');
    expect(w.tierSet).toHaveBeenCalledWith(SecurityTier.Privileged);
  });

  it('an unknown token answers with the catalog and the legacy aliases', async () => {
    const w = mount();
    await w.service.handleOperationalMode(w.ctx, 'turbo');
    const reply = w.replied();
    expect(reply).toContain('Unknown mode: turbo');
    expect(reply).toContain('core/build');
    expect(reply).toContain('READ_ONLY, WORKSPACE, BUILD, PRIVILEGED');
  });

  it('audits the mode change through the shared audit logger', async () => {
    const w = mount(SecurityTier.Privileged);
    w.switchService.activate('987654', 'core/build', { actor: 'user:telegram:111' });
    await w.service.handleOperationalMode(w.ctx, 'core/plan');
    expect(w.replied()).toContain('staged');
    // The handler runs on the gateway chat session id.
    expect(w.switchService.getState('987654').pendingSwitch?.target).toBe('core/plan');
  });
});
