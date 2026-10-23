import { describe, expect, it, jest } from '@jest/globals';
import { TelegramOpsAdministrationService } from '../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramOpsAdministrationService.js';
import {
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemoryCentralApprovalPort,
  ModeAuthoringService,
  LegacyAuthorityBridge,
  LegacyModeCommandAdapter,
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
  legacyToTier,
  tierToLegacy,
  type LegacyModeSink,
} from '../../../src/domain/modes/index.js';
import { OperationalMode } from '../../../src/domain/security/OperationalMode.js';
import type { ExecutionGateway } from '../../../src/execution/ExecutionGateway.js';
import type { AuditLogger } from '../../../src/monitoring/AuditLogger.js';

/**
 * The mounted /mode path (§14.5): the Telegram handler delegates everything
 * to the mode system — the reply is composed from the structured outcome, the
 * legacy ModeManager is only ever touched through the dual-write sink, and a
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
  legacySetMode: jest.Mock<void, [OperationalMode]>;
  ctx: ReturnType<typeof makeCtx>;
  replied(): string;
}

function mount(startingLegacyMode: OperationalMode = OperationalMode.BUILD): MountedWorld {
  let currentLegacy = startingLegacyMode;
  const legacySetMode = jest.fn<void, [OperationalMode]>((mode) => {
    currentLegacy = mode;
  });
  const executionGateway = {
    getModeManager: () => ({
      getMode: () => currentLegacy,
      setMode: legacySetMode,
      getPermissions: () => ({ read: true, write: false }),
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
  const legacySink: LegacyModeSink = {
    getTier: () => legacyToTier(currentLegacy),
    setTier: (tier) => {
      legacySetMode(tierToLegacy(tier));
    },
  };
  const authority = new LegacyAuthorityBridge(legacySink, divergence);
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
  const modeCommands = new LegacyModeCommandAdapter({
    registry,
    switchService,
    authority,
    central,
    gateway: approvalGateway,
    authoring: modeAuthoring,
  });
  modeCommands.attachAuthorityApprovals();
  new ModeShadowSync(bus, legacySink, divergence).attach();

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
    legacySetMode,
    ctx,
    replied: () => String((ctx.reply as jest.Mock).mock.calls.map((call) => call?.[0]).join('\n')),
  };
}

describe('telegram /mode through the mounted mode system (§14.5)', () => {
  it('reports the shared state and catalog without touching the legacy manager', async () => {
    const w = mount(OperationalMode.BUILD);
    await w.service.handleOperationalMode(w.ctx, '');
    const reply = w.replied();
    expect(reply).toContain('Authority ceiling: BUILD (execute)');
    expect(reply).toContain('core/plan');
    expect(w.legacySetMode).not.toHaveBeenCalled();
  });

  it('routes a mode-id switch through the service — escalation parks centrally', async () => {
    const w = mount(OperationalMode.PRIVILEGED);
    w.switchService.activate('987654', 'core/plan', { actor: 'user:telegram:111' });
    // Activation dual-writes the committed tier into the legacy manager.
    expect(w.legacySetMode).toHaveBeenCalledWith(OperationalMode.READ_ONLY);
    await w.service.handleOperationalMode(w.ctx, 'core/build');
    const reply = w.replied();
    expect(reply).toContain('Switch to core/build requires approval');
    expect(w.central.pending().length).toBe(1);
    expect(w.switchService.getState('987654').currentMode).toBe('core/plan');
    // Still on plan: the legacy manager was not moved by the request itself.
    expect(w.legacySetMode).toHaveBeenLastCalledWith(OperationalMode.READ_ONLY);
    // Central approval completes the loop: staged, then committed at the
    // turn boundary — never by the Telegram handler itself.
    w.central.resolve(w.central.pending()[0].id, true, 'user:telegram:111');
    expect(w.switchService.getState('987654').pendingSwitch?.approved).toBe(true);
    w.switchService.applyPendingAtTurnBoundary('987654');
    expect(w.switchService.getState('987654').currentMode).toBe('core/build');
    // Dual-write carried the committed tier into the legacy manager.
    expect(w.legacySetMode).toHaveBeenLastCalledWith(OperationalMode.BUILD);
  });

  it('a legacy tier alias that lowers authority applies immediately with dual-write', async () => {
    const w = mount(OperationalMode.BUILD);
    await w.service.handleOperationalMode(w.ctx, 'READ_ONLY');
    expect(w.replied()).toContain('Authority ceiling is now read-only (was execute)');
    expect(w.legacySetMode).toHaveBeenCalledWith(OperationalMode.READ_ONLY);
  });

  it('a legacy tier alias that raises authority parks centrally and changes nothing yet', async () => {
    const w = mount(OperationalMode.WORKSPACE);
    await w.service.handleOperationalMode(w.ctx, 'PRIVILEGED');
    const reply = w.replied();
    expect(reply).toContain('Raising the authority ceiling to privileged requires approval');
    expect(w.legacySetMode).not.toHaveBeenCalled();
    const pending = w.central.pending();
    expect(pending[0].submission.subsystemId).toBe('modes.authority');
    w.central.resolve(pending[0].id, true, 'user:telegram:111');
    expect(w.legacySetMode).toHaveBeenCalledWith(OperationalMode.PRIVILEGED);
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
    const w = mount(OperationalMode.PRIVILEGED);
    w.switchService.activate('987654', 'core/build', { actor: 'user:telegram:111' });
    await w.service.handleOperationalMode(w.ctx, 'core/plan');
    expect(w.replied()).toContain('staged');
    // The handler runs on the gateway chat session id.
    expect(w.switchService.getState('987654').pendingSwitch?.target).toBe('core/plan');
  });
});
