import {
  ChannelPluginRegistry,
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import {
  clearChannelGatewayModules,
  registerChannelGatewayModule,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayModuleRegistry.js';
import { defineChannelPlugin } from '../../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import { parseChannelPluginCatalog } from '../../../../../src/domain/channels/application/plugins/ChannelPluginCatalogContract.js';
import type { ChannelPluginModule } from '../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';

function makeModule(overrides: Partial<ChannelPluginModule> = {}): ChannelPluginModule {
  return {
    createGateway: () => ({}),
    isConfigured: () => true,
    ...overrides,
  };
}

function makePlugin(id: string, overrides: { createSurfaceGateway?: () => unknown } = {}) {
  return defineChannelPlugin({
    manifest: {
      id,
      label: id,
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
    module: makeModule(overrides),
  });
}

const catalog = (plugins: unknown[]) => ({ version: 1, plugins });

describe('ChannelPluginRegistry (P8/S0 unified registry)', () => {
  let registry: ChannelPluginRegistry;

  beforeEach(() => {
    clearChannelGatewayModules();
    resetChannelPluginRegistry();
    registry = new ChannelPluginRegistry();
  });

  it('registers a full plugin and rejects duplicates (fail-closed identity)', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    expect(() => registry.registerChannelPlugin(makePlugin('alpha'))).toThrow(/already registered/);
  });

  it('adopts legacy gateway modules as the transitions tier', () => {
    registerChannelGatewayModule({ id: 'LegacyChannel', createGateway: () => ({}), isConfigured: () => false });
    const adopted = registry.adoptLegacyChannelGatewayModules();
    expect(adopted).toBe(1);
    const registration = registry.resolveChannelPlugin('legacychannel');
    expect(registration?.tier).toBe('legacy');
    expect(registration?.manifest).toBeNull();
    expect(registration?.hasSurfaceGateway).toBe(false);
  });

  it('prefers a full plugin over a legacy twin with the same id', () => {
    registry.registerChannelPlugin(makePlugin('alpha', { createSurfaceGateway: () => ({ surface: true }) }));
    registerChannelGatewayModule({ id: 'alpha', createGateway: () => ({}), isConfigured: () => false });
    registry.adoptLegacyChannelGatewayModules();
    const registration = registry.resolveChannelPlugin('alpha');
    expect(registration?.tier).toBe('plugin');
    expect(registration?.manifest).not.toBeNull();
  });

  it('fails the catalog load on duplicate entries', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    expect(() => registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', primary: true },
      { id: 'alpha', primary: false },
    ]))).toThrow(/duplicate entry/);
  });

  it('fails the catalog load on catalog drift (entry without a plugin)', () => {
    expect(() => registry.loadChannelPluginCatalog(catalog([{ id: 'ghost', primary: true }])))
      .toThrow(/catalog drift/);
  });

  it('fails the catalog load with zero or multiple enabled primaries', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    registry.registerChannelPlugin(makePlugin('beta'));
    expect(() => registry.loadChannelPluginCatalog(catalog([{ id: 'alpha' }, { id: 'beta' }])))
      .toThrow(/must declare primary/);
    expect(() => registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', primary: true },
      { id: 'beta', primary: true },
    ]))).toThrow(/may be primary/);
  });

  it('resolves the primary surface plugin from the catalog', () => {
    registry.registerChannelPlugin(makePlugin('alpha', { createSurfaceGateway: () => ({ surface: 'alpha' }) }));
    registry.registerChannelPlugin(makePlugin('beta'));
    registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', primary: true },
      { id: 'beta' },
    ]));
    const primary = registry.resolvePrimarySurfacePlugin();
    expect(primary?.id).toBe('alpha');
    expect(registry.getPrimarySurfaceId()).toBe('alpha');
    expect(registry.listEnabledSurfaceModules()).toHaveLength(1);
  });

  it('excludes disabled plugins from activation (what is not enabled does not run)', () => {
    registry.registerChannelPlugin(makePlugin('alpha', { createSurfaceGateway: () => ({}) }));
    registry.registerChannelPlugin(makePlugin('beta'));
    registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', enabled: false, primary: true },
      { id: 'beta', primary: true },
    ]));
    // alpha's primary flag is ignored while disabled; beta is the only enabled primary.
    expect(registry.getPrimarySurfaceId()).toBe('beta');
    expect(registry.isChannelPluginEnabled('alpha')).toBe(false);
    expect(registry.listEnabledSurfaceModules()).toHaveLength(0);
  });

  it('treats registered-but-undeclared plugins as disabled and surfaces them', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    registry.registerChannelPlugin(makePlugin('beta'));
    registry.loadChannelPluginCatalog(catalog([{ id: 'alpha', primary: true }]));
    expect(registry.isChannelPluginEnabled('beta')).toBe(false);
    expect(registry.listUndeclaredPluginIds()).toEqual(['beta']);
  });

  it('reports configured=false when the configuration predicate throws', () => {
    registerChannelGatewayModule({
      id: 'explosive',
      createGateway: () => ({}),
      isConfigured: () => {
        throw new Error('config exploded');
      },
    });
    registry.adoptLegacyChannelGatewayModules();
    registry.loadChannelPluginCatalog(catalog([{ id: 'explosive', primary: true }]));
    expect(registry.resolveChannelPlugin('explosive')?.configured).toBe(false);
  });

  it('keeps the singleton lifecycle isolated for tests', () => {
    const first = getChannelPluginRegistry();
    first.registerChannelPlugin(makePlugin('solo'));
    resetChannelPluginRegistry();
    const second = getChannelPluginRegistry();
    expect(second).not.toBe(first);
    expect(second.resolveChannelPlugin('solo')).toBeNull();
  });

  it('validates the shipped declarative catalog (schema + single primary)', () => {
    // The shipped catalog must parse under the strict contract and declare
    // exactly one enabled primary — the boot's control surface. Registry
    // policy (drift, adoption) is proven above with explicit fixtures; the
    // full-boot wiring runs in production with the scan loader.
    const shipped = require('../../../../../config/channel-plugin-catalog.json');
    const parsed = parseChannelPluginCatalog(shipped);
    expect(parsed.version).toBe(1);
    expect(parsed.plugins.filter((entry) => entry.primary && entry.enabled)).toHaveLength(1);
    expect(parsed.plugins.find((entry) => entry.primary)?.id).toBe('telegram');
  });
});
