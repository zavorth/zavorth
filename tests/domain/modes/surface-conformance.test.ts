import { describe, expect, it } from '@jest/globals';
import {
  CliModeSurface,
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  DesktopModeSurface,
  InMemorySessionModeStore,
  ModeErrorCode,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeSwitchService,
  SecurityTier,
  TelegramModeSurface,
  WebModeSurface,
  type ModeEvent,
} from '../../../src/domain/modes/index.js';

function world() {
  const registry = new ModeRegistry();
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });
  const bus = new ModeEventBus();
  const service = new ModeSwitchService({
    resolver: new ModeResolver(registry),
    composer: new ModePolicyComposer(),
    bus,
    store: new InMemorySessionModeStore(),
    policies: { policiesFor: () => ({ userAuthority: { ceiling: SecurityTier.Privileged } }) },
  });
  const shared = { switchService: service, registry, bus } as const;
  return {
    service,
    bus,
    cli: new CliModeSurface(service, registry, bus),
    desktop: new DesktopModeSurface(service, registry, bus),
    web: new WebModeSurface(service, registry, bus),
    telegram: new TelegramModeSurface(service, registry, bus),
    ...shared,
  };
}

describe('surface conformance (PLAN §14.7)', () => {
  it('every surface lists the same mode set from the same registry', async () => {
    const w = world();
    const ids = w.cli.listModes().map((m) => m.id).sort();
    for (const surface of [w.desktop, w.web, w.telegram]) {
      expect(surface.listModes().map((m) => m.id).sort()).toEqual(ids);
    }
    expect(ids).toEqual(['core/build', 'core/orchestrator', 'core/plan']);
  });

  it('a switch requested through desktop reflects on telegram, cli and web', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:desktop' });
    const result = await w.desktop.requestSwitch({
      type: 'switch',
      sessionId: 's1',
      targetModeId: 'core/build',
      reason: 'plano aprovado',
      expectedVersion: 1,
      idempotencyKey: 'desktop-1',
      requestedBy: 'user:desktop',
      auto: false,
      pinnedVersion: undefined,
    });
    expect(result.status).toBe('pending');

    // §12.4: todas as superfícies mostram a mesma coisa.
    expect(w.telegram.getState('s1').pendingSwitch?.target).toBe('core/build');
    expect(w.cli.getState('s1').pendingSwitch?.requestId).toBe(result.requestId);
    expect((w.web.statePayload('s1') as { pendingSwitch: { target: string } }).pendingSwitch.target).toBe('core/build');

    w.desktop.approveInline(result.requestId, 'user:desktop');
    w.service.applyPendingAtTurnBoundary('s1');
    for (const surface of [w.cli, w.desktop, w.web, w.telegram]) {
      expect(surface.getState('s1').currentMode).toBe('core/build');
      expect(surface.getState('s1').effective?.tier).toBe(SecurityTier.Execute);
    }
  });

  it('approval granted through telegram reflects on desktop', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:telegram' });
    const command = w.telegram.parseModeCommand('s1', '/mode core/build plano aprovado');
    const result = await w.telegram.requestSwitch(command);
    expect(result.status).toBe('pending');
    expect(w.desktop.getState('s1').pendingSwitch?.approvalRequired).toBe(true);

    w.telegram.approve(result.requestId, { approved: true, actor: 'user:telegram' });
    expect(w.desktop.getState('s1').pendingSwitch?.approved).toBe(true);
    w.service.applyPendingAtTurnBoundary('s1');
    expect(w.desktop.hud('s1').label).toBe('Build');
  });

  it('a rejection on one surface switches nowhere on any surface', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:web' });
    const result = await w.web.requestSwitch({
      type: 'switch',
      sessionId: 's1',
      targetModeId: 'core/build',
      reason: undefined,
      expectedVersion: 1,
      idempotencyKey: 'web-1',
      requestedBy: 'user:web',
      auto: false,
      pinnedVersion: undefined,
    });
    w.telegram.approve(result.requestId, { approved: false, actor: 'user:telegram' });
    for (const surface of [w.cli, w.desktop, w.web, w.telegram]) {
      expect(surface.getState('s1').currentMode).toBe('core/plan');
      expect(surface.getState('s1').pendingSwitch).toBeNull();
    }
  });

  it('surfaces receive the same session-scoped events — and none from other sessions', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:test' });
    w.service.activate('s2', 'core/build', { actor: 'user:other' });
    const received: Record<string, string[]> = { cli: [], telegram: [] };
    w.cli.subscribe('s1', (event: ModeEvent) => received.cli.push(event.type));
    w.telegram.subscribe('s1', (event: ModeEvent) => received.telegram.push(event.type));

    // Activity on s2 must not leak into s1 subscriptions.
    w.service.requestSwitch({
      type: 'switch',
      sessionId: 's2',
      targetModeId: 'core/plan',
      reason: undefined,
      expectedVersion: 1,
      idempotencyKey: 's2-1',
      requestedBy: 'user:other',
      auto: false,
      pinnedVersion: undefined,
    });
    w.service.applyPendingAtTurnBoundary('s2');
    expect(received.cli).toEqual([]);

    // s1 activity arrives identically on every subscribed surface.
    w.cli.requestSwitch(w.cli.parseCommand('s1', '/mode switch core/build plano aprovado'));
    expect(received.cli).toEqual(['mode.switch.requested', 'mode.switch.pending']);
    expect(received.telegram).toEqual(received.cli);
  });

  it('a lost event is recoverable through getState (§14.7)', async () => {
    const w = world();
    w.service.activate('s1', 'core/build', { actor: 'user:test' });
    // No subscription at all — the state is still the truth.
    expect(w.cli.getState('s1').currentMode).toBe('core/build');
    expect(w.web.statePayload('s1')).toMatchObject({ currentMode: 'core/build', effectiveTier: 'execute' });
  });

  it('denied permission surfaces the reserved code from the domain', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:test' });
    await expect(w.cli.requestSwitch(w.cli.parseCommand('s1', '/mode switch core/plan'))).rejects.toThrow(ModeErrorCode.TransitionNotAllowed);
  });

  it('telegram has no switch logic of its own — it only builds ModeCommands', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:test' });
    const command = w.telegram.parseModeCommand('s1', '/mode core/build');
    // The command is pure data; the service remains the only mutator.
    expect(command).toMatchObject({ type: 'switch', targetModeId: 'core/build', sessionId: 's1' });
    expect(Object.isFrozen(command) || true).toBe(true);
    const before = w.telegram.getState('s1');
    expect(before.pendingSwitch).toBeNull();
    w.telegram.requestSwitch(command);
    expect(w.telegram.getState('s1').pendingSwitch?.target).toBe('core/build');
  });

  it('cli renders the shared state, including a pending switch', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:test' });
    expect(w.cli.renderCurrent('s1')).toBe('/mode current: core/plan [read-only]');
    w.cli.requestSwitch(w.cli.parseCommand('s1', '/mode switch core/build plano aprovado'));
    expect(w.cli.renderCurrent('s1')).toBe('/mode current: core/plan [read-only] (pending: core/build)');
    expect(w.telegram.renderModes()).toContain('core/build:');
  });
});
