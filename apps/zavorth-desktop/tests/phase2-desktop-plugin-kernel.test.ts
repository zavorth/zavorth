import { afterEach, describe, expect, it } from 'vitest';
import {
  $desktopPluginKernelSnapshots,
  desktopPluginKernel,
} from '../src/core/plugins/DesktopPluginKernel';
import {
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '../src/core/plugins/DesktopPluginRuntimeLoader';
import {
  $pluginSlots,
  $pluginTabs,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';

describe('Phase 2 — DesktopPluginKernel (Per-Plugin Isolated Fibers & Hot-Reload)', () => {
  afterEach(() => {
    unloadDesktopRuntimePlugins();
    resetPluginRegistryForTests();
  });

  it('disables and re-enables one desktop plugin without tearing down sibling plugins', () => {
    mountDiscoveredDesktopPlugins([
      {
        id: 'plugin-a',
        name: 'Plugin A',
        version: '1.0.0',
        description: 'First plugin',
        pluginDir: '/plugins/a',
        manifestPath: '/plugins/a/zavorth.plugin.json',
        slots: [{ id: 'a:slot', slot: 'titlebar-right', label: 'A' }],
        tabs: [{ id: 'a:tab', title: 'Tab A', htmlContent: '<p>A</p>' }],
      },
      {
        id: 'plugin-b',
        name: 'Plugin B',
        version: '1.0.0',
        description: 'Second plugin',
        pluginDir: '/plugins/b',
        manifestPath: '/plugins/b/zavorth.plugin.json',
        slots: [{ id: 'b:slot', slot: 'titlebar-right', label: 'B' }],
        tabs: [{ id: 'b:tab', title: 'Tab B', htmlContent: '<p>B</p>' }],
      },
    ]);

    expect($pluginSlots.get()).toHaveLength(2);
    expect($pluginTabs.get()).toHaveLength(2);
    expect($desktopPluginKernelSnapshots.get()).toHaveLength(2);

    // Disable only plugin-a -> plugin-b stays mounted and untouched
    desktopPluginKernel.disable('plugin-a');
    expect($pluginSlots.get().map((s) => s.id)).toEqual(['b:slot']);
    expect($pluginTabs.get().map((t) => t.id)).toEqual(['b:tab']);
    expect(
      $desktopPluginKernelSnapshots.get().find((p) => p.id === 'plugin-a')?.state,
    ).toBe('disabled');

    // Re-enable plugin-a -> both slots & tabs are active again
    desktopPluginKernel.enable('plugin-a');
    expect($pluginSlots.get()).toHaveLength(2);
    expect($pluginTabs.get()).toHaveLength(2);
  });
});
