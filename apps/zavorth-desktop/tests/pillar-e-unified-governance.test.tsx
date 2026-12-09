import { afterEach, describe, expect, it } from 'vitest';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import {
  getDesktopSurface,
  resetDesktopSurfaceRegistryForTests,
} from '../src/core/plugins/DesktopSurfaceRegistry';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';
import {
  $backendKernelSnapshot,
  refreshBackendKernelSnapshot,
  registerBackendKernelTransport,
  reloadBackendKernelPluginFromUi,
  resetBackendKernelBridgeForTests,
  toggleBackendKernelPluginFromUi,
  type BackendKernelSnapshot,
} from '../src/core/plugins/BackendKernelSyncBridge';

describe('Pillar E — Unified Governance, Settings Surface Plugin & Backend Sync Bridge', () => {
  afterEach(() => {
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
    resetBackendKernelBridgeForTests();
  });

  it('registers settings as a reversible Desktop surface plugin', () => {
    registerBuiltinDesktopSurfacePlugins();

    expect(getDesktopSurface('settings')?.pluginId).toBe('zavorth.surface.settings');
    desktopPluginKernel.disable('zavorth.surface.settings');
    expect(getDesktopSurface('settings')).toBeNull();

    desktopPluginKernel.enable('zavorth.surface.settings');
    expect(getDesktopSurface('settings')?.pluginId).toBe('zavorth.surface.settings');
  });

  it('syncs, toggles, and reloads backend kernel plugins via BackendKernelSyncBridge', async () => {
    let state: BackendKernelSnapshot = {
      totalPlugins: 2,
      activeCount: 2,
      plugins: [
        {
          id: 'zavorth.core.memory',
          name: 'Memory',
          version: '1.0.0',
          state: 'active',
          providedServices: ['memory.manager'],
        },
        {
          id: 'zavorth.core.providers',
          name: 'Providers',
          version: '1.0.0',
          state: 'active',
          providedServices: ['llm.runtime'],
        },
      ],
    };

    registerBackendKernelTransport({
      getSnapshot: async () => state,
      togglePlugin: async (pluginId, enabled) => {
        const nextPlugins = state.plugins.map((p) =>
          p.id === pluginId ? { ...p, state: enabled ? ('active' as const) : ('disabled' as const) } : p,
        );
        state = {
          totalPlugins: nextPlugins.length,
          activeCount: nextPlugins.filter((p) => p.state === 'active').length,
          plugins: nextPlugins,
        };
        return state;
      },
      reloadPlugin: async () => state,
    });

    await refreshBackendKernelSnapshot();
    expect($backendKernelSnapshot.get()?.activeCount).toBe(2);

    await toggleBackendKernelPluginFromUi('zavorth.core.memory', false);
    expect($backendKernelSnapshot.get()?.activeCount).toBe(1);
    expect(
      $backendKernelSnapshot.get()?.plugins.find((p) => p.id === 'zavorth.core.memory')?.state,
    ).toBe('disabled');

    const reloaded = await reloadBackendKernelPluginFromUi('zavorth.core.providers');
    expect(reloaded?.totalPlugins).toBe(2);
  });
});
