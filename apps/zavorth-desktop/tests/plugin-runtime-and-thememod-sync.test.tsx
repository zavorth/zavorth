import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  discoverDesktopPluginsFromDisk,
  readActiveBackendThemeMod,
} from '../electron/services/DesktopPluginHostService';
import {
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import {
  $activePluginTabId,
  $pluginSlots,
  $pluginTabs,
  registerPluginSlot,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';
import { PluginSlot, PluginTabHost } from '../src/presentation/components/PluginSlot';

describe('Phase 1 — Desktop Plugin Runtime Loader, Slot ErrorBoundary & ThemeMod Sync', () => {
  const tempDirs: string[] = [];
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(async () => {
    unloadDesktopRuntimePlugins();
    resetPluginRegistryForTests();
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('reads active backend ThemeMod from ~/.zavorth/dev-mods and rejects traversal ids', () => {
    const modsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dev-mods-'));
    tempDirs.push(modsDir);

    fs.writeFileSync(
      path.join(modsDir, 'aurora-night.json'),
      JSON.stringify({ id: 'aurora-night', name: 'Aurora Night', mode: 'dark' }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(modsDir, 'active.json'),
      JSON.stringify({ activeModId: 'aurora-night' }),
      'utf8',
    );

    const loaded = readActiveBackendThemeMod(modsDir);
    expect(loaded?.id).toBe('aurora-night');

    // Path traversal attempt is safely rejected
    fs.writeFileSync(
      path.join(modsDir, 'active.json'),
      JSON.stringify({ activeModId: '../secret' }),
      'utf8',
    );
    expect(readActiveBackendThemeMod(modsDir)).toBeNull();
  });

  it('discovers plugins from disk, mounts slots & sandboxed custom tabs, and unloads cleanly', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const pluginsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-desk-plugins-'));
    tempDirs.push(pluginsRoot);

    const pluginDir = path.join(pluginsRoot, 'release-radar');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'ui.html'), '<h1>Release Radar</h1>', 'utf8');
    fs.writeFileSync(
      path.join(pluginDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'release-radar',
        name: 'Release Radar',
        description: 'Tracks live deploys',
        desktop: {
          htmlEntry: 'ui.html',
          slots: [{ id: 'release-radar:titlebar-right', slot: 'titlebar-right', label: 'Radar' }],
          tabs: [{ id: 'release-radar:tab', title: 'Release Radar', htmlEntry: 'ui.html' }],
        },
      }),
      'utf8',
    );

    const discovered = discoverDesktopPluginsFromDisk([pluginsRoot]);
    expect(discovered).toHaveLength(1);
    expect(discovered[0]?.tabs[0]?.htmlContent).toBe('<h1>Release Radar</h1>');

    mountDiscoveredDesktopPlugins(discovered);
    expect($pluginSlots.get()).toHaveLength(1);
    expect($pluginTabs.get()).toHaveLength(1);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <PluginSlot name="titlebar-right" />
          <PluginTabHost />
        </I18nProvider>,
      );
    });

    const slotBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="plugin-slot-entry-release-radar:titlebar-right"]',
    );
    expect(slotBtn).not.toBeNull();

    await act(async () => {
      slotBtn?.click();
    });

    expect($activePluginTabId.get()).toBe('release-radar:tab');
    const iframe = container.querySelector<HTMLIFrameElement>(
      '[data-testid="plugin-tab-iframe-release-radar:tab"]',
    );
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');

    // Reversible teardown closes active tab and unmounts slot
    await act(async () => {
      unloadDesktopRuntimePlugins();
    });
    expect($pluginSlots.get()).toHaveLength(0);
    expect($pluginTabs.get()).toHaveLength(0);
    expect($activePluginTabId.get()).toBeNull();
  });

  it('isolates crashing slot renderers inside PluginSlotErrorBoundary', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const BrokenComponent: React.FC = () => {
      throw new Error('Plugin exploded');
    };
    registerPluginSlot({
      id: 'broken-slot',
      pluginId: 'broken-plugin',
      slot: 'titlebar-right',
      render: () => <BrokenComponent />,
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <PluginSlot name="titlebar-right" />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="plugin-error-fallback-broken-plugin"]')).not.toBeNull();
  });
});
