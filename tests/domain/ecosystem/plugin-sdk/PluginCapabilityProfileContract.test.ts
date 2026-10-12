import {
  CapabilityAccessDeniedException,
  createAttenuatedPluginContext,
  resolveCapabilityProfile,
  ZavorthPluginCapabilityAuditSink,
} from '../../../../src/domain/ecosystem/plugin-sdk/ZavorthPluginCapabilityProfileContract.js';
import type { PluginContext } from '../../../../src/domain/ecosystem/plugin-sdk/types.js';
import type { PluginManifest } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';

const buildFullContext = (): PluginContext => ({
  pluginId: 'test-plugin',
  manifest: {} as PluginManifest,
  logger: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
  storage: { get: async () => null, set: async () => {}, delete: async () => false, clear: async () => {}, listKeys: async () => [] },
  events: { on: () => () => {}, emit: () => {} },
  config: {},
  registerTool: () => () => {},
  unregisterTool: () => false,
  registerHook: () => () => {},
  hasPermission: () => true,
  fetch: async () => new Response(),
  fs: { readFile: async () => '', writeFile: async () => {} },
  exec: async () => ({ exitCode: 0, stdout: '', stderr: '' }),
  assertWebSocket: async () => {},
});

const buildManifest = (permissions: PluginManifest['permissions']): PluginManifest => ({
  name: 'test-plugin',
  version: '1.0.0',
  description: 'test',
  main: 'index.js',
  capabilities: [],
  permissions,
});

describe('resolveCapabilityProfile', () => {
  const events: Array<{ pluginId: string; kind: string; reason: string }> = [];
  const sink: ZavorthPluginCapabilityAuditSink = { onProfileResolved: (input) => events.push(input) };

  beforeEach(() => { events.length = 0; });

  it('restricted manifest gets a restricted profile with its declared permissions', () => {
    const profile = resolveCapabilityProfile(buildManifest(['network.http']), sink);
    expect(profile.kind).toBe('restricted');
    expect((profile as { permissions: string[] }).permissions).toEqual(['network.http']);
    expect(events[0].kind).toBe('restricted');
  });

  it('manifest without permissions gets legacy_unrestricted and emits a deprecation audit event', () => {
    const manifest = buildManifest([]);
    const profile = resolveCapabilityProfile(manifest, sink);
    expect(profile.kind).toBe('legacy_unrestricted');
    expect(events[0].pluginId).toBe('test-plugin');
    expect(events[0].reason).toContain('deprecated');
  });
});

describe('createAttenuatedPluginContext', () => {
  it('grants declared capabilities and blocks undeclared gateway fields with a typed exception', () => {
    const full = buildFullContext();
    const profile = { kind: 'restricted' as const, permissions: ['network.http' as const] };
    const attenuated = createAttenuatedPluginContext(full, profile);

    expect(typeof attenuated.fetch).toBe('function');
    expect(() => attenuated.fs).toThrow(CapabilityAccessDeniedException);
    expect(() => attenuated.exec).toThrow(CapabilityAccessDeniedException);
    expect(() => attenuated.assertWebSocket).toThrow(CapabilityAccessDeniedException);
  });

  it('CapabilityAccessDeniedException carries pluginId and capability name', () => {
    const full = buildFullContext();
    const attenuated = createAttenuatedPluginContext(full, {
      kind: 'restricted',
      permissions: ['network.http'],
    });
    try {
      void attenuated.fs;
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(CapabilityAccessDeniedException);
      expect((err as CapabilityAccessDeniedException).pluginId).toBe('test-plugin');
      expect((err as CapabilityAccessDeniedException).deniedCapability).toBe('fs');
    }
  });

  it('legacy_unrestricted profile passes the full context through untouched', () => {
    const full = buildFullContext();
    const attenuated = createAttenuatedPluginContext(full, { kind: 'legacy_unrestricted' });
    expect(attenuated).toBe(full);
  });

  it('full restricted profile exposes every gateway field', () => {
    const full = buildFullContext();
    const attenuated = createAttenuatedPluginContext(full, {
      kind: 'restricted',
      permissions: ['filesystem.read', 'filesystem.write', 'network.http', 'network.websocket', 'shell.exec'],
    });
    expect(typeof attenuated.fs.readFile).toBe('function');
    expect(typeof attenuated.fetch).toBe('function');
    expect(typeof attenuated.exec).toBe('function');
    expect(typeof attenuated.assertWebSocket).toBe('function');
  });

  it('non-gateway fields (logger, storage, registerTool, hasPermission) always pass through', () => {
    const full = buildFullContext();
    const attenuated = createAttenuatedPluginContext(full, {
      kind: 'restricted',
      permissions: [],
    });
    expect(attenuated.pluginId).toBe('test-plugin');
    expect(typeof attenuated.logger.info).toBe('function');
    expect(attenuated.storage.listKeys).toBeDefined();
    expect(attenuated.registerTool).toBeDefined();
    expect(attenuated.hasPermission('network.http')).toBe(true);
  });

  it('does not mutate the original context object', () => {
    const full = buildFullContext();
    createAttenuatedPluginContext(full, { kind: 'restricted', permissions: [] });
    expect(typeof full.fs.writeFile).toBe('function');
    expect(typeof full.fetch).toBe('function');
  });
});
