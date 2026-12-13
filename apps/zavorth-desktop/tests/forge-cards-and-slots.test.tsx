import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  proposeForgePlugin,
  resetForgeProposalsForTests,
} from '../src/core/plugins/ForgeActionCardBridge';
import {
  $pluginTabs,
  registerPluginSlot,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';
import { unloadDesktopRuntimePlugins } from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import { resetDesktopSurfaceRegistryForTests } from '../src/core/plugins/DesktopSurfaceRegistry';
import { ForgeProposalCardDock } from '../src/presentation/zones/composer/ForgeProposalCardDock';
import { PluginSlot } from '../src/presentation/components/PluginSlot';

describe('Phase 5 — ForgeProposalCardDock & Multi-Zone PluginSlots', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(async () => {
    unloadDesktopRuntimePlugins();
    desktopPluginKernel.reset();
    resetPluginRegistryForTests();
    resetDesktopSurfaceRegistryForTests();
    resetForgeProposalsForTests();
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
  });

  it('applies and rolls back a forged plugin proposal directly from ForgeProposalCardDock', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    proposeForgePlugin({
      id: 'forge-card-1',
      slug: 'perf-hud',
      title: 'Perf HUD',
      description: 'Live FPS and token rate monitor',
      previewPlugin: {
        id: 'perf-hud',
        name: 'Perf HUD',
        version: '1.0.0',
        description: 'Live FPS and token rate monitor',
        pluginDir: '/plugins/perf-hud',
        manifestPath: '/plugins/perf-hud/zavorth.plugin.json',
        slots: [],
        tabs: [{ id: 'perf-hud:tab', title: 'Perf HUD', htmlContent: '<div>HUD</div>' }],
      },
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <ForgeProposalCardDock />
        </I18nProvider>,
      );
    });

    const applyBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="forge-proposal-apply-forge-card-1"]',
    );
    expect(applyBtn).not.toBeNull();

    await act(async () => {
      applyBtn?.click();
    });

    expect($pluginTabs.get().some((t) => t.id === 'perf-hud:tab')).toBe(true);
    const rollbackBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="forge-proposal-rollback-forge-card-1"]',
    );
    expect(rollbackBtn).not.toBeNull();

    await act(async () => {
      rollbackBtn?.click();
    });

    expect($pluginTabs.get().some((t) => t.id === 'perf-hud:tab')).toBe(false);
    expect(container.querySelector('[data-testid="forge-proposal-card-forge-card-1"]')).toBeNull();
  });

  it('renders plugins into ide-statusbar and browser-toolbar slots independently', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    registerPluginSlot({
      id: 'sb-1',
      pluginId: 'metrics',
      slot: 'ide-statusbar',
      render: () => <span data-testid="statusbar-plugin-badge">99ms</span>,
    });
    registerPluginSlot({
      id: 'bt-1',
      pluginId: 'inspector',
      slot: 'browser-toolbar',
      render: () => <span data-testid="browser-plugin-badge">CSS</span>,
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <PluginSlot name="ide-statusbar" />
          <PluginSlot name="browser-toolbar" />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="statusbar-plugin-badge"]')?.textContent).toBe('99ms');
    expect(container.querySelector('[data-testid="browser-plugin-badge"]')?.textContent).toBe('CSS');
  });
});
