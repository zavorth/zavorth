import { afterEach, describe, expect, it } from 'vitest';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import {
  $registeredDesktopChromeWidgets,
  isDesktopChromeWidgetEnabled,
  resetDesktopChromeRegistryForTests,
} from '../src/core/plugins/DesktopChromeRegistry';
import { resetDesktopSurfaceRegistryForTests } from '../src/core/plugins/DesktopSurfaceRegistry';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';

describe('Frente 3 — Desktop Chrome Widget Plugins', () => {
  afterEach(() => {
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
    resetDesktopChromeRegistryForTests();
  });

  it('registers sidebar, statusbar, command-palette, and overlays as reversible chrome plugins', () => {
    registerBuiltinDesktopSurfacePlugins();

    const ids = $registeredDesktopChromeWidgets.get().map((w) => w.id);
    expect(ids).toEqual(
      expect.arrayContaining(['sidebar', 'statusbar', 'command-palette', 'overlays']),
    );

    desktopPluginKernel.disable('zavorth.chrome.sidebar');
    expect(isDesktopChromeWidgetEnabled('sidebar')).toBe(false);
    expect(isDesktopChromeWidgetEnabled('statusbar')).toBe(true);
    expect(isDesktopChromeWidgetEnabled('command-palette')).toBe(true);
    expect(isDesktopChromeWidgetEnabled('overlays')).toBe(true);

    desktopPluginKernel.enable('zavorth.chrome.sidebar');
    expect(isDesktopChromeWidgetEnabled('sidebar')).toBe(true);
  });
});
