import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import {
  applyPersistedBackendProfile,
  handleBackendKernelGovernanceCommand,
  reloadBackendKernelPlugin,
  toggleBackendKernelPlugin,
} from '../../../src/domain/ecosystem/plugins/BackendPluginGovernanceBridge.js';
import { readBackendPluginProfile } from '../../../src/domain/ecosystem/plugins/BackendPluginProfileStore.js';

const tempDirs: string[] = [];

function createTempProfilePath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pillar-e-'));
  tempDirs.push(dir);
  return path.join(dir, 'backend-plugin-profile.json');
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pillar E: Backend Plugin Profile Persistence & Governance Bridge', () => {
  it('persists disabled backend plugins to disk and restores disabled state across kernel restarts', () => {
    const profilePath = createTempProfilePath();

    const kernel1 = new ZavorthPluginKernel();
    const dispose1 = registerCoreSubsystemPluginsOnKernel(kernel1);

    const toggleResult = toggleBackendKernelPlugin(
      CORE_SUBSYSTEM_PLUGIN_IDS.orchestration,
      false,
      kernel1,
      profilePath,
    );

    expect(toggleResult.ok).toBe(true);
    expect(kernel1.getService('orchestration.swarm')).toBeUndefined();
    expect(readBackendPluginProfile(profilePath).disabledPluginIds).toEqual([
      CORE_SUBSYSTEM_PLUGIN_IDS.orchestration,
    ]);
    dispose1();

    // Simulate fresh backend boot with a new ZavorthPluginKernel
    const kernel2 = new ZavorthPluginKernel();
    const dispose2 = registerCoreSubsystemPluginsOnKernel(kernel2);
    const restoredSnapshot = applyPersistedBackendProfile(kernel2, profilePath);

    const orchEntry = restoredSnapshot.plugins.find(
      (p) => p.id === CORE_SUBSYSTEM_PLUGIN_IDS.orchestration,
    );
    expect(orchEntry?.state).toBe('disabled');
    expect(kernel2.getService('orchestration.swarm')).toBeUndefined();
    expect(kernel2.getService('llm.runtime')).toBeDefined();

    // Re-enabling updates disk profile and activates the plugin
    const reEnable = toggleBackendKernelPlugin(
      CORE_SUBSYSTEM_PLUGIN_IDS.orchestration,
      true,
      kernel2,
      profilePath,
    );
    expect(reEnable.ok).toBe(true);
    expect(kernel2.getService('orchestration.swarm')).toBeDefined();
    expect(readBackendPluginProfile(profilePath).disabledPluginIds).toEqual([]);

    dispose2();
  });

  it('reloads an active backend kernel plugin cleanly via governance bridge', () => {
    const kernel = new ZavorthPluginKernel();
    const dispose = registerCoreSubsystemPluginsOnKernel(kernel);

    const reloadResult = reloadBackendKernelPlugin(CORE_SUBSYSTEM_PLUGIN_IDS.providers, kernel);
    expect(reloadResult.ok).toBe(true);
    expect(
      reloadResult.snapshot.plugins.find((p) => p.id === CORE_SUBSYSTEM_PLUGIN_IDS.providers)?.state,
    ).toBe('active');

    const cmdSnapshot = handleBackendKernelGovernanceCommand({ action: 'snapshot' }, kernel);
    expect(cmdSnapshot.ok).toBe(true);
    expect(cmdSnapshot.snapshot.totalPlugins).toBe(Object.keys(CORE_SUBSYSTEM_PLUGIN_IDS).length);

    dispose();
  });
});
