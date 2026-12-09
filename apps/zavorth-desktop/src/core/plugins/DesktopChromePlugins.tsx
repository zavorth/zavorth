import { createDefaultTranslator } from '@zavorth/ui';
import { desktopPluginKernel } from './DesktopPluginKernel';
import { isPluginDisabledInProfile } from './DesktopPluginProfileStore';
import {
  registerDesktopChromeWidget,
  type DesktopChromeWidgetId,
} from './DesktopChromeRegistry';

interface BuiltinChromeWidgetSpec {
  readonly id: DesktopChromeWidgetId;
  readonly pluginId: string;
  readonly title: string;
  readonly description: string;
}

const tChrome = createDefaultTranslator();

const BUILTIN_CHROME_WIDGET_SPECS: readonly BuiltinChromeWidgetSpec[] = [
  {
    id: 'sidebar',
    pluginId: 'zavorth.chrome.sidebar',
    title: 'Navigation Sidebar',
    description: 'Primary collapsible sidebar rail and hover-peek navigation.',
  },
  {
    id: 'statusbar',
    pluginId: 'zavorth.chrome.statusbar',
    title: 'IDE Statusbar',
    description: 'Bottom status bar shown in IDE workspace mode.',
  },
  {
    id: 'command-palette',
    pluginId: 'zavorth.chrome.command-palette',
    title: tChrome('commandPalette.title'),
    description: 'Global Ctrl/Cmd+K command palette modal.',
  },
  {
    id: 'overlays',
    pluginId: 'zavorth.chrome.overlays',
    title: 'Shell Overlays & Drawers',
    description: 'Agent inspector drawer, find bar, session switcher, floating surfaces, and tour overlay.',
  },
];

let chromeRegistered = false;

/**
 * Registers Desktop shell chrome widgets as independent reversible plugins on `desktopPluginKernel`.
 */
export function registerBuiltinDesktopChromePlugins(): void {
  if (chromeRegistered) return;
  chromeRegistered = true;

  for (const spec of BUILTIN_CHROME_WIDGET_SPECS) {
    desktopPluginKernel.register({
      id: spec.pluginId,
      name: spec.title,
      version: '1.0.0',
      description: spec.description,
      enabledByDefault: !isPluginDisabledInProfile(spec.pluginId),
      apply: (ctx) => {
        ctx.effect(
          registerDesktopChromeWidget({
            id: spec.id,
            pluginId: spec.pluginId,
            title: spec.title,
          }),
        );
      },
    });
  }
}

export function resetBuiltinDesktopChromePluginsForTests(): void {
  for (const spec of BUILTIN_CHROME_WIDGET_SPECS) {
    desktopPluginKernel.unregister(spec.pluginId);
  }
  chromeRegistered = false;
}
