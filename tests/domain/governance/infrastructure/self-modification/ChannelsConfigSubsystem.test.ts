import { ChannelsConfigSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/ChannelsConfigSubsystem.js';
import type { ChannelPluginHotSwapService } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import {
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import type { ChannelPluginModule } from '../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';

function makeModule(): ChannelPluginModule {
  return { createGateway: () => ({}), isConfigured: () => true };
}

function makePlugin(id: string, label: string) {
  return defineChannelPlugin({
    manifest: {
      id,
      label,
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        editMessages: false,
        reactToMessages: false,
        interactiveApprovals: false,
        mediaAttachments: false,
        webhookIngress: false,
        sessionManagement: false,
      },
    },
    module: makeModule(),
  });
}

/** In-memory hot-swap double recording every operation it receives. */
function makeHotSwapStub() {
  const calls: Array<{ op: string; id: string; requestedBy?: string }> = [];
  const stub = {
    calls,
    async enableChannelPlugin(id: string, options?: { requestedBy?: string }) {
      calls.push({ op: 'enable', id, requestedBy: options?.requestedBy });
      return { id, action: 'enable' as const, state: 'active' as const, message: `${id} enabled (stub)` };
    },
    async disableChannelPlugin(id: string, options?: { requestedBy?: string }) {
      calls.push({ op: 'disable', id, requestedBy: options?.requestedBy });
      return { id, action: 'disable' as const, state: 'dormant' as const, message: `${id} disabled (stub)` };
    },
    async reloadChannelPlugin(id: string, options?: { requestedBy?: string }) {
      calls.push({ op: 'reload', id, requestedBy: options?.requestedBy });
      return {
        id,
        action: 'reload' as const,
        state: 'active' as const,
        message: `${id} reloaded (stub)`,
        moduleUrl: 'file://plugins/stub.ts?hotswap-1',
      };
    },
    listSwappablePlugins() {
      return [
        { id: 'alpha', label: 'ALPHA', enabled: true, primary: true, configured: true, running: true, hasSurfaceGateway: false },
        { id: 'beta', label: 'BETA', enabled: false, primary: false, configured: true, running: false, hasSurfaceGateway: false },
      ];
    },
  };
  return stub as unknown as ChannelPluginHotSwapService;
}

describe('ChannelsConfigSubsystem (P8/S5 — delegate over the unified channel truth)', () => {
  beforeEach(() => {
    resetChannelPluginRegistry();
    const registry = getChannelPluginRegistry();
    registry.registerChannelPlugin(makePlugin('alpha', 'ALPHA'));
    registry.registerChannelPlugin(makePlugin('beta', 'BETA'));
    registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [
        { id: 'alpha', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ],
    });
  });

  afterEach(() => {
    resetChannelPluginRegistry();
  });

  it('describes the unified registry plugins with live activation state (no stale copy)', () => {
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => makeHotSwapStub() });
    const description = subsystem.describe();
    const state = description.state as {
      totalChannels: number;
      enabledChannels: number;
      runningChannels: number;
      channels: Array<{ channelId: string; enabled: boolean; primary: boolean; running: boolean }>;
    };
    expect(state.totalChannels).toBe(2);
    expect(state.enabledChannels).toBe(1);
    expect(state.runningChannels).toBe(1);
    expect(state.channels.find((c) => c.channelId === 'alpha')).toMatchObject({ enabled: true, primary: true, running: true });
    expect(state.channels.find((c) => c.channelId === 'beta')).toMatchObject({ enabled: false, primary: false, running: false });
    // The schema is honest: runtime lifecycle operations only.
    expect((description.changeSchema.properties as { operation: { enum: string[] } }).operation.enum)
      .toEqual(['enable', 'disable', 'reload']);
  });

  it('validates only real registered plugins and real operations (fail-closed)', () => {
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => makeHotSwapStub() });
    expect(subsystem.validate({ operation: 'enable', channelId: 'alpha' })).toEqual({ ok: true });
    expect(subsystem.validate({ operation: 'disable', channelId: 'beta' })).toEqual({ ok: true });
    expect(subsystem.validate({ operation: 'reload', channelId: 'alpha' })).toEqual({ ok: true });
    const unknown = subsystem.validate({ operation: 'enable', channelId: 'matrix-custom' });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.errors.join(' ')).toMatch(/not a registered plugin/);
      expect(unknown.errors.join(' ')).toMatch(/system_introspect/);
    }
    const badOp = subsystem.validate({ operation: 'set', channelId: 'alpha' });
    expect(badOp.ok).toBe(false);
    // The pre-S5 stale surface (set/remove/botToken env writes) is extinct.
    if (!badOp.ok) expect(badOp.errors.join(' ')).toMatch(/Allowed: enable, disable, reload/);
  });

  it('applies enable/disable/reload through the hot-swap service (runtime swap, no restart)', async () => {
    const stub = makeHotSwapStub();
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => stub });

    const enabled = await subsystem.apply({ operation: 'enable', channelId: 'beta' });
    expect(enabled).toMatchObject({ success: true, channelId: 'beta', operation: 'enable', state: 'active' });

    const disabled = await subsystem.apply({ operation: 'disable', channelId: 'alpha' });
    expect(disabled).toMatchObject({ success: true, channelId: 'alpha', operation: 'disable', state: 'dormant' });

    const reloaded = await subsystem.apply({ operation: 'reload', channelId: 'alpha' });
    expect(reloaded).toMatchObject({ success: true, channelId: 'alpha', operation: 'reload', state: 'active' });
    expect((reloaded as { moduleUrl?: string }).moduleUrl).toContain('hotswap');

    const calls = (stub as unknown as { calls: Array<{ op: string; id: string; requestedBy?: string }> }).calls;
    expect(calls.map((c) => `${c.op}:${c.id}`)).toEqual(['enable:beta', 'disable:alpha', 'reload:alpha']);
    expect(calls.every((c) => c.requestedBy === 'system_config')).toBe(true);
  });

  it('fails closed with a precise error when the hot-swap service is not composed', async () => {
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => null });
    await expect(subsystem.apply({ operation: 'enable', channelId: 'alpha' }))
      .rejects.toThrow(/hot-swap service is not composed/);
  });

  it('restore flips changed activations back through the same runtime service (rollback)', async () => {
    const stub = makeHotSwapStub();
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => stub });
    // Snapshot taken when alpha was enabled (per the seeded catalog).
    const snapshot = subsystem.snapshot();
    expect(snapshot).toMatchObject({
      plugins: [{ id: 'alpha', enabled: true }, { id: 'beta', enabled: false }],
    });
    // Simulate the applied change: beta became enabled; snapshot wants it back off.
    const registry = getChannelPluginRegistry();
    registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [
        { id: 'alpha', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ],
    });
    await subsystem.restore(snapshot);
    const calls = (stub as unknown as { calls: Array<{ op: string; id: string; requestedBy?: string }> }).calls;
    expect(calls).toEqual([{ op: 'disable', id: 'beta', requestedBy: 'system_config:rollback' }]);
  });

  it('healthcheck reports the unified registry truth', () => {
    const subsystem = new ChannelsConfigSubsystem({ hotSwapService: () => null });
    expect(subsystem.healthcheck()).toBe(true);
  });
});
