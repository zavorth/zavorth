import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginSandbox } from '../../../../src/domain/ecosystem/plugin-sdk/sandbox.js';
import { PLUGIN_PERMISSIONS } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';
import type { PluginManifest } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';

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
    const enforced = new Set<string>(PLUGIN_PERMISSIONS.filter((permission) =>
      PluginSandbox.isEnforced(permission),
    ));
    const knownUnenforced = new Set<string>([
      'audio.capture',
      'audio.playback',
      'screen.capture',
      'memory.read',
      'memory.write',
      'session.read',
    ]);
    expect(enforced).toEqual(
      new Set(['network.http', 'filesystem.read', 'filesystem.write', 'shell.exec', 'network.websocket', 'middleware.intercept']),
    );
    const covered = new Set<string>([...enforced, ...knownUnenforced]);
    expect(covered).toEqual(new Set<string>([...PLUGIN_PERMISSIONS]));
  });

  describe('call-site enforcement (F6)', () => {
    const fsManifest: PluginManifest = {
      ...manifest,
      permissions: ['filesystem.read', 'filesystem.write'],
    };
    const execManifest: PluginManifest = {
      ...manifest,
      permissions: ['shell.exec'],
    };
    const noPermissionsManifest: PluginManifest = { ...manifest, permissions: [] };

    async function withRoot(run: (root: string) => Promise<void>): Promise<void> {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sandbox-f6-'));
      try {
        await run(root);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }

    it('readFile requires filesystem.read', async () => {
      await withRoot(async (root) => {
        fs.writeFileSync(path.join(root, 'data.txt'), 'hello', 'utf8');
        const denied = new PluginSandbox('no-fs', noPermissionsManifest, { rootDir: root });
        await expect(denied.readFile('data.txt')).rejects.toThrow(/filesystem\.read/);

        const allowed = new PluginSandbox('fs-ok', fsManifest, { rootDir: root });
        await expect(allowed.readFile('data.txt')).resolves.toBe('hello');
      });
    });

    it('writeFile requires filesystem.write and stays inside the plugin root', async () => {
      await withRoot(async (root) => {
        const readOnly = new PluginSandbox('read-only', { ...manifest, permissions: ['filesystem.read'] }, { rootDir: root });
        await expect(readOnly.writeFile('out.txt', 'x')).rejects.toThrow(/filesystem\.write/);

        const allowed = new PluginSandbox('fs-ok', fsManifest, { rootDir: root });
        await allowed.writeFile('nested/out.txt', 'ok');
        expect(fs.readFileSync(path.join(root, 'nested', 'out.txt'), 'utf8')).toBe('ok');

        await expect(allowed.readFile('../escape.txt')).rejects.toThrow(/escapes plugin root/);
        await expect(allowed.writeFile('..\\win-escape.txt', 'x')).rejects.toThrow(/escapes plugin root/);
      });
    });

    it('exec requires shell.exec and runs without a shell', async () => {
      await withRoot(async (root) => {
        const denied = new PluginSandbox('no-exec', noPermissionsManifest, { rootDir: root });
        await expect(denied.exec('node', ['--version'])).rejects.toThrow(/shell\.exec/);

        const allowed = new PluginSandbox('exec-ok', execManifest, { rootDir: root });
        const result = await allowed.exec('node', ['-e', 'process.stdout.write("sandbox-ok")']);
        expect(result.code).toBe(0);
        expect(result.stdout).toBe('sandbox-ok');

        await expect(allowed.exec(path.join(root, 'bin', 'custom'))).rejects.toThrow(/not allowed/);
      });
    });

    it('assertWebSocket enforces permission and scheme', async () => {
      const denied = new PluginSandbox('no-ws', noPermissionsManifest);
      await expect(denied.assertWebSocket('wss://example.com/socket')).rejects.toThrow(/network\.websocket/);

      const allowed = new PluginSandbox('ws-ok', { ...manifest, permissions: ['network.websocket'] });
      await expect(allowed.assertWebSocket('https://example.com/no')).rejects.toThrow(/ws.*scheme/i);
      await expect(allowed.assertWebSocket('not a url')).rejects.toThrow(/[Ii]nvalid/);
    });
  });
});
