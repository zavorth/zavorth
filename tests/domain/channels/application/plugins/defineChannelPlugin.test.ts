import { defineChannelPlugin } from '../../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import type { ChannelPluginModule } from '../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';

const validManifest = {
  id: 'discord',
  label: 'Discord',
  manifestVersion: 1,
  capabilities: {
    sendMessage: true,
    editMessages: true,
    reactToMessages: true,
    interactiveApprovals: true,
    mediaAttachments: true,
    webhookIngress: false,
    sessionManagement: true,
  },
};

function validModule(): ChannelPluginModule {
  return {
    createGateway: () => ({}),
    createSurfaceGateway: () => ({}),
    isConfigured: () => true,
  };
}

describe('defineChannelPlugin (P8/S0 canonical factory)', () => {
  it('assembles and freezes a valid plugin', () => {
    const plugin = defineChannelPlugin({
      manifest: validManifest,
      module: validModule(),
      hooks: { onReady: () => undefined },
      commandSurface: { commands: [{ name: 'status', description: 'Report channel status.' }] },
    });
    expect(Object.isFrozen(plugin)).toBe(true);
    expect(plugin.manifest.id).toBe('discord');
    expect(typeof plugin.hooks?.onReady).toBe('function');
    expect(plugin.commandSurface?.commands).toHaveLength(1);
  });

  it('rejects a manifest that fails the strict contract', () => {
    expect(() => defineChannelPlugin({ manifest: { id: 'discord' }, module: validModule() }))
      .toThrow(/Invalid channel plugin manifest/);
  });

  it('rejects a module without createGateway', () => {
    const broken = validModule();
    delete (broken as Partial<ChannelPluginModule>).createGateway;
    expect(() => defineChannelPlugin({ manifest: validManifest, module: broken }))
      .toThrow(/createGateway/);
  });

  it('rejects a module without isConfigured', () => {
    const broken = validModule();
    delete (broken as Partial<ChannelPluginModule>).isConfigured;
    expect(() => defineChannelPlugin({ manifest: validManifest, module: broken }))
      .toThrow(/isConfigured/);
  });

  it('rejects non-function hooks', () => {
    expect(() => defineChannelPlugin({
      manifest: validManifest,
      module: validModule(),
      hooks: { onReady: 'yes' as unknown as () => void },
    })).toThrow(/onReady/);
  });

  it('rejects a command without a description', () => {
    expect(() => defineChannelPlugin({
      manifest: validManifest,
      module: validModule(),
      commandSurface: { commands: [{ name: 'status', description: '' }] },
    })).toThrow(/description/);
  });

  it('rejects a command without a name', () => {
    expect(() => defineChannelPlugin({
      manifest: validManifest,
      module: validModule(),
      commandSurface: { commands: [{ name: '  ', description: 'x' }] },
    })).toThrow(/without a name/);
  });
});
