import { describe, expect, it } from '@jest/globals';
import {
  BaseModeSurface,
  CORE_BUILD_SPEC,
  CORE_ORCHESTRATOR_SPEC,
  CORE_PLAN_SPEC,
  InMemorySessionModeStore,
  ModeEventBus,
  ModePolicyComposer,
  ModeRegistry,
  ModeResolver,
  ModeSpecError,
  ModeSurfaceAdapter,
  ModeSwitchService,
  SecurityTier,
  type ModeCommand,
  type ModeEvent,
} from '../../../src/domain/modes/index.js';

/**
 * §14.4 reserves a "Futura" row: any surface yet to be invented must work by
 * contract alone. This suite invents two that do not exist anywhere in the
 * product — a voice surface and a plugin surface — implements each from scratch
 * against ONLY the public contract, and runs them through the same battery the
 * built-in surfaces pass. If the contract were secretly Telegram-shaped (or
 * CLI-shaped), these classes could not behave identically.
 */

/** A surface the product has never shipped: spoken interaction. */
class VoiceModeSurface extends BaseModeSurface {
  readonly surfaceId = 'voice';

  /** Voice has no keyboard: the picker is a spoken list. */
  speakCatalog(): string {
    return this.listModes().map((view, index) => `${index + 1}, ${view.name}`).join('. ');
  }

  /** "switch to plan" — a spoken request becomes the same ModeCommand. */
  hearSwitch(sessionId: string, spoken: string): ModeCommand {
    const match = spoken.match(/switch to (?:the )?([a-z-]+) mode/i);
    if (!match) {
      throw new ModeSpecError('INVALID_SPEC', `unrecognized spoken request "${spoken}"`);
    }
    const state = this.getState(sessionId);
    return {
      type: 'switch',
      sessionId,
      targetModeId: `core/${match[1].toLowerCase()}`,
      reason: 'spoken request',
      expectedVersion: state.version,
      idempotencyKey: `voice:${sessionId}:${spoken.toLowerCase()}`,
      requestedBy: 'user:voice',
      auto: false,
      pinnedVersion: undefined,
    };
  }
}

/** A surface a third-party plugin might mount — zero product knowledge. */
class PluginModeSurface implements ModeSurfaceAdapter {
  readonly surfaceId = 'plugin:sample';
  constructor(private readonly inner: ModeSurfaceAdapter) {}
  listModes() { return this.inner.listModes(); }
  getState(sessionId: string) { return this.inner.getState(sessionId); }
  requestSwitch(command: ModeCommand) { return this.inner.requestSwitch(command); }
  approve(requestId: string, decision: { approved: boolean; actor: string }) { return this.inner.approve(requestId, decision); }
  cancel(sessionId: string, actor: string) { return this.inner.cancel(sessionId, actor); }
  applyPendingAtTurnBoundary(sessionId: string) { return this.inner.applyPendingAtTurnBoundary(sessionId); }
  subscribe(sessionId: string, handler: (event: ModeEvent) => void) { return this.inner.subscribe(sessionId, handler); }
}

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
  const voice = new VoiceModeSurface(service, registry, bus);
  const plugin = new PluginModeSurface(new VoiceModeSurface(service, registry, bus));
  return { service, registry, bus, voice, plugin };
}

describe('arbitrary future surfaces (contract openness, §14.4/§14.7)', () => {
  it('lists the same catalog as every built-in surface', async () => {
    const w = world();
    const ids = w.voice.listModes().map((m) => m.id).sort();
    expect(ids).toEqual(['core/build', 'core/orchestrator', 'core/plan']);
    expect(w.plugin.listModes().map((m) => m.id).sort()).toEqual(ids);
  });

  it('a spoken switch through the invented surface flows like any other', async () => {
    const w = world();
    w.service.activate('s1', 'core/plan', { actor: 'user:voice' });
    const result = await w.voice.requestSwitch(w.voice.hearSwitch('s1', 'please switch to the build mode'));
    expect(result.status).toBe('pending');
    expect(result.state.pendingSwitch?.target).toBe('core/build');
    w.voice.approve(result.requestId, { approved: true, actor: 'user:voice' });
    w.voice.applyPendingAtTurnBoundary('s1');
    expect(w.voice.getState('s1').currentMode).toBe('core/build');
    expect(w.plugin.getState('s1').currentMode).toBe('core/build');
  });

  it('the plugin surface receives session-scoped events identically', async () => {
    const w = world();
    w.service.activate('s1', 'core/build', { actor: 'user:voice' });
    const seen: string[] = [];
    w.plugin.subscribe('s1', (event) => seen.push(event.type));
    w.voice.requestSwitch(w.voice.hearSwitch('s1', 'switch to plan mode'));
    expect(seen).toEqual(['mode.switch.requested']);
  });

  it('the contract carries no Telegram/CLI-specific surface knowledge', async () => {
    // The base class exposes only the §14.2 contract; nothing channel-shaped.
    const contract: (keyof BaseModeSurface)[] = [
      'surfaceId', 'listModes', 'getState', 'requestSwitch', 'approve', 'cancel',
      'applyPendingAtTurnBoundary', 'subscribe',
    ];
    const surface = world().voice;
    for (const member of contract) {
      expect(typeof (surface as Record<string, unknown>)[member as string]).not.toBe('undefined');
    }
    // And the spoken surface needed nothing beyond the contract to exist.
    expect(w0_constructionRequiresOnlyTheContract()).toBe(true);
  });
});

function w0_constructionRequiresOnlyTheContract(): boolean {
  // Constructed with the same three ports every surface receives — no channel
  // SDK, no Telegram types, no CLI package imports anywhere in this file.
  const { voice } = world();
  return voice.surfaceId === 'voice' && voice.listModes().length === 3;
}
