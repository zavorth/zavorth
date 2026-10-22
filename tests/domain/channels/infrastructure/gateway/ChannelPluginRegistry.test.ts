import {
  ChannelPluginRegistry,
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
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
    resetChannelPluginRegistry();
    registry = new ChannelPluginRegistry();
  });

  it('registers a full plugin and rejects duplicates (fail-closed identity)', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    expect(() => registry.registerChannelPlugin(makePlugin('alpha'))).toThrow(/already registered/);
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
    registry.registerChannelPlugin(defineChannelPlugin({
      manifest: {
        id: 'explosive',
        label: 'Explosive',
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
      module: {
        createGateway: () => ({}),
        isConfigured: () => {
          throw new Error('config exploded');
        },
      },
    }));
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

describe('ChannelPluginRegistry hot-swap (P8/S4 — runtime enable/disable/reload primitives)', () => {
  let registry: ChannelPluginRegistry;

  beforeEach(() => {
    resetChannelPluginRegistry();
    registry = new ChannelPluginRegistry();
  });

  it('unregisters a disabled plugin and forgets its identity', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    registry.registerChannelPlugin(makePlugin('beta'));
    registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', enabled: false, primary: false },
      { id: 'beta', enabled: true, primary: true },
    ]));
    registry.unregisterChannelPlugin('alpha');
    expect(registry.resolveChannelPlugin('alpha')).toBeNull();
    expect(registry.resolveChannelPlugin('beta')).not.toBeNull();
  });

  it('refuses to unregister an ENABLED plugin (fail-closed — would strand its catalog entry)', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    registry.registerChannelPlugin(makePlugin('beta'));
    registry.loadChannelPluginCatalog(catalog([
      { id: 'alpha', enabled: true, primary: true },
      { id: 'beta', enabled: true, primary: false },
    ]));
    expect(() => registry.unregisterChannelPlugin('alpha')).toThrow(/disable it before unregistering/);
    expect(() => registry.unregisterChannelPlugin('beta')).toThrow(/disable it before unregistering/);
    expect(registry.resolveChannelPlugin('alpha')).not.toBeNull();
  });

  it('refuses to unregister an unknown plugin with a precise error', () => {
    expect(() => registry.unregisterChannelPlugin('ghost')).toThrow(/not registered/);
  });

  it('replaces an existing registration inside a hot-swap session and commits it', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    const originalModule = registry.resolveChannelPlugin('alpha')?.module;
    const session = registry.beginHotSwapSession();
    expect(session.isOpen).toBe(true);
    // A cache-busted re-import re-declares the same id — replace, not throw.
    registry.registerChannelPlugin(makePlugin('alpha'));
    session.commit();
    expect(session.isOpen).toBe(false);
    const swapped = registry.resolveChannelPlugin('alpha');
    expect(swapped).not.toBeNull();
    expect(swapped?.module).not.toBe(originalModule);
  });

  it('rolls the registration state back exactly when the swapped-in import fails', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    const originalModule = registry.resolveChannelPlugin('alpha')?.module;
    const session = registry.beginHotSwapSession();
    registry.registerChannelPlugin(makePlugin('alpha')); // replacement
    registry.registerChannelPlugin(makePlugin('fresh')); // newly added by the bad import
    session.rollback();
    expect(registry.resolveChannelPlugin('fresh')).toBeNull();
    expect(registry.resolveChannelPlugin('alpha')?.module).toBe(originalModule);
    // The registry is writable again after rollback (session closed).
    registry.registerChannelPlugin(makePlugin('gamma'));
    expect(registry.resolveChannelPlugin('gamma')).not.toBeNull();
  });

  it('keeps duplicate registration a contract violation OUTSIDE a session', () => {
    registry.registerChannelPlugin(makePlugin('alpha'));
    expect(() => registry.registerChannelPlugin(makePlugin('alpha'))).toThrow(/already registered/);
  });

  it('fails closed on concurrent hot-swap sessions', () => {
    const first = registry.beginHotSwapSession();
    expect(() => registry.beginHotSwapSession()).toThrow(/already open/);
    first.commit();
    const second = registry.beginHotSwapSession();
    expect(second.isOpen).toBe(true);
    second.rollback();
    expect(() => registry.beginHotSwapSession()).not.toThrow();
  });
});
