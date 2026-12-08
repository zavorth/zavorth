import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { resolveActiveCreatorModePrompt } from '../../../src/domain/ecosystem/plugins/ZavorthCreatorPreset.js';
import { registerCoreRuntimeServicesOnKernel } from '../../../src/domain/ecosystem/plugins/ZavorthKernelBuiltinBridges.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pillar-g-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pillar G: Live Runtime Injection & Creator Kernel Gate', () => {
  it('resolves Creator Mode prompt with live inventory when active and returns null when disabled', () => {
    const root = createTempDir();
    fs.mkdirSync(path.join(root, 'plugins', 'my-live-widget'), { recursive: true });
    fs.mkdirSync(path.join(root, 'skills', 'deploy-check'), { recursive: true });

    const kernel = new ZavorthPluginKernel();
    const dispose = registerCoreSubsystemPluginsOnKernel(kernel);

    const activePrompt = resolveActiveCreatorModePrompt(root, kernel);
    expect(activePrompt).not.toBeNull();
    expect(activePrompt).toContain('my-live-widget');
    expect(activePrompt).toContain('deploy-check');
    expect(activePrompt).toContain('window.zavorth.theme.get()');

    kernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.creator);
    expect(resolveActiveCreatorModePrompt(root, kernel)).toBeNull();

    kernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.creator);
    expect(resolveActiveCreatorModePrompt(root, kernel)).toContain('my-live-widget');

    dispose();
  });

  it('wires live foundation runtime objects into ZavorthPluginKernel via registerCoreRuntimeServicesOnKernel', () => {
    const root = createTempDir();
    const kernel = new ZavorthPluginKernel();
    const liveProviders = { kind: 'live-runtime-composition' };
    const liveSessions = { kind: 'live-session-anchor' };
    const liveMemory = { kind: 'live-context-engine' };
    const liveAutonomy = { kind: 'live-agent-gateway' };
    const liveSwarm = { kind: 'live-task-manager' };

    const dispose = registerCoreRuntimeServicesOnKernel(kernel, root, {
      providerRegistry: liveProviders,
      sessionStore: liveSessions,
      memoryManager: liveMemory,
      autonomyEngine: liveAutonomy,
      swarmCoordinator: liveSwarm,
    });

    expect(kernel.getService('providers.registry')).toBe(liveProviders);
    expect(kernel.getService('sessions.store')).toBe(liveSessions);
    expect(kernel.getService('memory.manager')).toBe(liveMemory);
    expect(kernel.getService('autonomy.engine')).toBe(liveAutonomy);
    expect(kernel.getService('orchestration.swarm')).toBe(liveSwarm);

    dispose();
  });
});
