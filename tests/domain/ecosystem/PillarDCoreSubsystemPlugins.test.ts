import { describe, expect, it, vi } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
  type CoreSubsystemDescriptor,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';

describe('Pillar D: Core Backend Subsystem Kernel Plugins', () => {
  it('registers all 5 core runtime subsystems on ZavorthPluginKernel and exposes their services', () => {
    const kernel = new ZavorthPluginKernel();
    const fakeLlmRuntime = { id: 'llm-runtime-live' };
    const fakeSessionStore = { id: 'sqlite-session-store' };

    const disposeAll = registerCoreSubsystemPluginsOnKernel(kernel, {
      llmRuntime: fakeLlmRuntime,
      sessionStore: fakeSessionStore,
    });

    const snapshot = kernel.snapshot();
    for (const pluginId of Object.values(CORE_SUBSYSTEM_PLUGIN_IDS)) {
      expect(snapshot.plugins.some((p) => p.id === pluginId && p.state === 'active')).toBe(true);
    }

    expect(kernel.getService('llm.runtime')).toBe(fakeLlmRuntime);
    expect(kernel.getService('sessions.store')).toBe(fakeSessionStore);

    const memoryDescriptor = kernel.getService<CoreSubsystemDescriptor>('memory.manager');
    expect(memoryDescriptor?.subsystem).toBe('memory');
    expect(memoryDescriptor?.status).toBe('ready');

    const autonomyDescriptor = kernel.getService<CoreSubsystemDescriptor>('scheduler.cron');
    expect(autonomyDescriptor?.subsystem).toBe('autonomy');

    const swarmDescriptor = kernel.getService<CoreSubsystemDescriptor>('orchestration.swarm');
    expect(swarmDescriptor?.subsystem).toBe('orchestration');

    const creatorPreset = kernel.getService<{ presetId: string }>('creator.preset');
    expect(creatorPreset?.presetId).toBe('zavorth-creator');
    expect(typeof kernel.getService('creator.promptBuilder')).toBe('function');

    disposeAll();
    expect(kernel.getService('llm.runtime')).toBeUndefined();
    expect(kernel.getService('sessions.store')).toBeUndefined();
  });

  it('reversibly disposes an individual core subsystem without affecting sibling subsystems', () => {
    const kernel = new ZavorthPluginKernel();
    const onDisposeSubsystem = vi.fn();

    const disposeAll = registerCoreSubsystemPluginsOnKernel(kernel, {
      onDisposeSubsystem,
    });

    kernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.memory);

    expect(onDisposeSubsystem).toHaveBeenCalledTimes(1);
    expect(onDisposeSubsystem).toHaveBeenCalledWith('memory');
    expect(kernel.getService('memory.manager')).toBeUndefined();
    expect(kernel.getService('context.compaction')).toBeUndefined();

    // Sibling core subsystems stay active
    expect(kernel.getService('llm.runtime')).toBeDefined();
    expect(kernel.getService('sessions.store')).toBeDefined();
    expect(kernel.getService('scheduler.cron')).toBeDefined();
    expect(kernel.getService('orchestration.swarm')).toBeDefined();

    // Re-enabling restores the memory subsystem services
    kernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.memory);
    expect(kernel.getService('memory.manager')).toBeDefined();
    expect(kernel.getService('context.compaction')).toBeDefined();

    disposeAll();
  });
});
