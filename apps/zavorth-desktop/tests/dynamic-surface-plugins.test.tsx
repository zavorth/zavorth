import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';
import {
  $registeredDesktopSurfaces,
  getDesktopSurface,
  registerDesktopSurface,
  resetDesktopSurfaceRegistryForTests,
} from '../src/core/plugins/DesktopSurfaceRegistry';
import {
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import { activeSurfaceStore, openSurface } from '../src/core/shell/SurfaceBus';

describe('Phase 3 — Dynamic Desktop Surface Plugins & Core Migration', () => {
  afterEach(() => {
    unloadDesktopRuntimePlugins();
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
    desktopPluginKernel.reset();
    activeSurfaceStore.set('workspace');
  });

  it('registers built-in surfaces as isolated plugins that can be disabled and re-enabled independently', () => {
    registerBuiltinDesktopSurfacePlugins();

    expect(getDesktopSurface('kanban')).not.toBeNull();
    expect(getDesktopSurface('artifacts')).not.toBeNull();
    expect(getDesktopSurface('codex')).not.toBeNull();

    // Disable only kanban -> kanban unregisters cleanly while siblings remain active
    desktopPluginKernel.disable('zavorth.surface.kanban');
    expect(getDesktopSurface('kanban')).toBeNull();
    expect(getDesktopSurface('artifacts')).not.toBeNull();
    expect(getDesktopSurface('codex')).not.toBeNull();

    // Re-enable kanban -> restored cleanly
    desktopPluginKernel.enable('zavorth.surface.kanban');
    expect(getDesktopSurface('kanban')).not.toBeNull();
  });

  it('allows custom third-party plugins to register and open first-class Desktop surfaces', () => {
    registerBuiltinDesktopSurfacePlugins();

    desktopPluginKernel.register({
      id: 'acme.custom-analytics',
      name: 'Acme Analytics',
      apply: (ctx) => {
        ctx.effect(
          registerDesktopSurface({
            id: 'custom-analytics',
            pluginId: 'acme.custom-analytics',
            title: 'Acme Analytics',
            render: () => <div data-testid="acme-analytics-view">Analytics</div>,
          }),
        );
      },
    });

    openSurface('custom-analytics');
    expect(activeSurfaceStore.get()).toBe('custom-analytics');
    expect(getDesktopSurface('custom-analytics')?.pluginId).toBe('acme.custom-analytics');
  });

  it('preserves built-in surface plugins when unloading external runtime plugins', () => {
    registerBuiltinDesktopSurfacePlugins();
    const initialCount = $registeredDesktopSurfaces.get().length;

    mountDiscoveredDesktopPlugins([
      {
        id: 'forged-radar',
        name: 'Forged Radar',
        version: '1.0.0',
        description: 'External plugin',
        pluginDir: '/plugins/forged-radar',
        manifestPath: '/plugins/forged-radar/zavorth.plugin.json',
        slots: [],
        tabs: [{ id: 'radar-main', title: 'Radar', htmlContent: '<h1>Radar</h1>' }],
      },
    ]);

    expect(getDesktopSurface('plugin:radar-main')).not.toBeNull();
    expect($registeredDesktopSurfaces.get().length).toBe(initialCount + 1);

    unloadDesktopRuntimePlugins();
    expect(getDesktopSurface('plugin:radar-main')).toBeNull();
    expect($registeredDesktopSurfaces.get().length).toBe(initialCount);
    expect(getDesktopSurface('kanban')).not.toBeNull();
  });
});
