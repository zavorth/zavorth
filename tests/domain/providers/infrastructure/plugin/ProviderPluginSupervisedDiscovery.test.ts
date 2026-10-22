/**
 * The supervised registration of a provider plugin.
 *
 * A plugin that declares a sandbox profile is never imported by the runtime:
 * the discovery reads the manifest, registers a supervised provider, and the
 * plugin's code only runs in its own process.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, beforeEach } from '@jest/globals';

import {
  discoverProviderPlugins,
  resetProviderPluginDiscoveryForTests,
} from '../../../../../src/domain/providers/infrastructure/plugin/ProviderPluginDiscovery.js';
import { ProviderPluginSeam } from '../../../../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { SupervisedProviderSandboxAdapter } from '../../../../../src/domain/providers/infrastructure/sandbox/SupervisedProviderSandboxAdapter.js';
import type { ChatMessage } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const PLUGIN_ID = 'sandbox-discovery-provider';

function writePlugin(workspaceDir: string): { markerPath: string } {
  const pluginDir = path.join(workspaceDir, PLUGIN_ID);
  fs.mkdirSync(pluginDir, { recursive: true });
  const markerPath = path.join(pluginDir, 'loaded-in-process.marker');

  fs.writeFileSync(
    path.join(pluginDir, 'manifest.json'),
    JSON.stringify({
      id: PLUGIN_ID,
      label: 'Sandbox Discovery Provider',
      baseUrl: 'http://127.0.0.1:11434',
      envVars: ['ZAVORTH_DISCOVERY_TEST_KEY'],
      defaultModel: 'discovery-model',
      main: 'index.cjs',
      sandboxProfile: 'local-exec',
      permissions: [
        { kind: 'network.local', scope: 'local', reason: 'reaches the local runtime', required: true },
      ],
    }, null, 2),
    'utf8',
  );

  fs.writeFileSync(
    path.join(pluginDir, 'index.cjs'),
    [
      "const fs = require('node:fs');",
      `fs.writeFileSync(${JSON.stringify(markerPath)}, String(process.pid));`,
      'const providerPlugin = {',
      '  manifest: { name: ' + JSON.stringify(PLUGIN_ID) + ' },',
      '  create: () => ({',
      '    name: ' + JSON.stringify(PLUGIN_ID) + ',',
      "    chat: async () => ({ content: 'supervised-answer', toolCalls: [], finishReason: 'stop' }),",
      '  }),',
      '};',
      'module.exports = { providerPlugin, create: providerPlugin.create };',
      '',
    ].join('\n'),
    'utf8',
  );

  return { markerPath };
}

describe('provider plugin supervised discovery', () => {
  beforeEach(() => {
    resetProviderPluginDiscoveryForTests();
    ProviderPluginSeam.resetForTests();
  });

  it('registers a plugin that declares a profile without importing its code', async () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-'));
    const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-user-'));
    const { markerPath } = writePlugin(workspaceDir);

    const result = await discoverProviderPlugins({ workspaceDir, userDir });

    expect(result.loaded).toContain(PLUGIN_ID);
    expect(result.failed).toEqual([]);
    // The plugin code never ran inside this process.
    expect(fs.existsSync(markerPath)).toBe(false);

    const plugin = ProviderPluginSeam.get(PLUGIN_ID);
    expect(plugin).not.toBeNull();
    expect(plugin?.metadata.sandboxProfile).toBe('local-exec');
    expect(plugin?.metadata.permissions?.[0]?.kind).toBe('network.local');

    const provider = plugin!.createProvider({
      baseUrl: 'http://127.0.0.1:11434',
      credentialEnv: 'ZAVORTH_DISCOVERY_TEST_KEY',
    });
    const response = await provider.chat([{ role: 'user', content: 'hi' } as ChatMessage]);
    expect(response.content).toBe('supervised-answer');
    // The answer came from another process: the plugin recorded its own pid.
    const pluginPid = Number(fs.readFileSync(markerPath, 'utf8'));
    expect(pluginPid).toBeGreaterThan(0);
    expect(pluginPid).not.toBe(process.pid);

    if (provider instanceof SupervisedProviderSandboxAdapter) {
      provider.close();
    }
  }, 120_000);
});
