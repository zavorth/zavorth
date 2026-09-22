import { PluginSandbox } from '../../src/plugin-sdk/sandbox.js';
import { PLUGIN_PERMISSIONS } from '../../src/plugin-sdk/manifest.js';
import type { PluginManifest } from '../../src/plugin-sdk/manifest.js';

describe('PluginSandbox', () => {
  const manifest: PluginManifest = {
    name: 'test-sandbox-plugin',
    version: '1.0.0',
    description: 'Sandbox verification plugin',
    main: 'index.js',
    capabilities: ['tools'],
    permissions: ['filesystem.read'], // network.http is missing
  };

  it('should verify granted permissions correctly', () => {
    const sandbox = new PluginSandbox('test-plugin', manifest);
    expect(sandbox.hasPermission('filesystem.read')).toBe(true);
    expect(sandbox.hasPermission('filesystem.write')).toBe(false);
    expect(sandbox.hasPermission('network.http')).toBe(false);
  });

  it('should throw error when asserting missing permission', () => {
    const sandbox = new PluginSandbox('test-plugin', manifest);
    expect(() => {
      sandbox.assertPermission('network.http', 'Calling external API');
    }).toThrow(/denied permission "network.http"/);
  });

  it('should keep an explicit enforcement inventory per permission (ratchet)', () => {
    const enforced = new Set<string>([
      'network.http', // PluginSandbox.fetch
    ]);
    const knownUnenforced = new Set<string>([
      'filesystem.read',
      'filesystem.write',
      'network.websocket',
      'shell.exec',
      'audio.capture',
      'audio.playback',
      'screen.capture',
      'memory.read',
      'memory.write',
      'session.read',
    ]);
    const covered = new Set<string>([...enforced, ...knownUnenforced]);
    expect(covered).toEqual(new Set<string>([...PLUGIN_PERMISSIONS]));
  });
});
