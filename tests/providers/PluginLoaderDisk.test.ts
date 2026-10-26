import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadDiskProviderPlugins } from '../../src/domain/providers/infrastructure/plugins/PluginLoader.js';
import { ProviderPluginSeam } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';

describe('PluginLoader - loadDiskProviderPlugins', () => {
  const testDir = path.join(os.tmpdir(), `zavorth-disk-plugin-test-${Date.now()}`);

  beforeAll(() => {
    fs.mkdirSync(testDir, { recursive: true });
  });

  afterAll(() => {
    try {
      fs.rmSync(testDir, { recursive: true, force: true });
    } catch {
      // Cleanup best effort
    }
  });

  it('scans directory, validates manifest, and registers disk provider plugin', async () => {
    const pluginDir = path.join(testDir, 'mock-disk-provider');
    fs.mkdirSync(pluginDir, { recursive: true });

    const manifest = {
      id: 'mock-disk-provider',
      label: 'Mock Disk Provider',
      protocol: 'openai_compatible',
      defaultModel: 'mock-v1',
      baseUrl: 'http://127.0.0.1:9999/v1',
      main: 'index.js',
    };
    fs.writeFileSync(path.join(pluginDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    const code = `
      module.exports = {
        metadata: {
          id: 'mock-disk-provider',
          label: 'Mock Disk Provider',
          protocol: 'openai_compatible',
          defaultModel: 'mock-v1',
        },
        createProvider: (ctx) => ({
          name: 'mock-disk-provider',
          chat: async () => ({ content: 'hello from disk plugin', toolCalls: [] }),
          streamChat: async function* () {
            yield { type: 'start', accumulated: '', done: false };
            yield { type: 'done', accumulated: 'hello', done: true, response: { content: 'hello', toolCalls: [] } };
          },
        }),
      };
    `;
    fs.writeFileSync(path.join(pluginDir, 'index.js'), code, 'utf8');

    const result = await loadDiskProviderPlugins(testDir);
    expect(result.loaded).toContain('mock-disk-provider');
    expect(result.failed).toHaveLength(0);

    const registered = ProviderPluginSeam.get('mock-disk-provider');
    expect(registered).not.toBeNull();
    expect(registered?.metadata.label).toBe('Mock Disk Provider');

    const providerInstance = registered?.createProvider({ baseUrl: null, credentialEnv: null });
    expect(providerInstance).toBeDefined();
    const chatRes = await providerInstance?.chat([{ role: 'user', content: 'test' }]);
    expect(chatRes?.content).toBe('hello from disk plugin');
  });

  it('reports failure gracefully if manifest is corrupted', async () => {
    const badDir = path.join(testDir, 'corrupted-plugin');
    fs.mkdirSync(badDir, { recursive: true });
    fs.writeFileSync(path.join(badDir, 'manifest.json'), '{ invalid json', 'utf8');

    const result = await loadDiskProviderPlugins(testDir);
    expect(result.failed.some((f) => f.dir === badDir)).toBe(true);
  });
});
