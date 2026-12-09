import { afterEach, describe, expect, it } from 'vitest';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import {
  $registeredDesktopSurfaces,
  getDesktopSurface,
  resetDesktopSurfaceRegistryForTests,
} from '../src/core/plugins/DesktopSurfaceRegistry';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';

describe('Pillar D — Primary Desktop Surface Pluginization', () => {
  afterEach(() => {
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
  });

  it('registers marketplace, capabilities, bots, ide, and workspace as first-class Desktop plugins', () => {
    registerBuiltinDesktopSurfacePlugins();

    const ids = $registeredDesktopSurfaces.get().map((surface) => surface.id);
    expect(ids).toContain('marketplace');
    expect(ids).toContain('capabilities');
    expect(ids).toContain('bots');
    expect(ids).toContain('ide');
    expect(ids).toContain('workspace');
    expect(ids).toContain('plugin-kernel');
  });

  it('reversibly unregisters and restores a primary surface when toggled in desktopPluginKernel', () => {
    registerBuiltinDesktopSurfacePlugins();

    expect(getDesktopSurface('marketplace')?.pluginId).toBe('zavorth.surface.marketplace');
    desktopPluginKernel.disable('zavorth.surface.marketplace');

    expect(getDesktopSurface('marketplace')).toBeNull();
    expect(getDesktopSurface('bots')).not.toBeNull();
    expect(getDesktopSurface('workspace')).not.toBeNull();

    desktopPluginKernel.enable('zavorth.surface.marketplace');
    expect(getDesktopSurface('marketplace')?.pluginId).toBe('zavorth.surface.marketplace');
  });
});
