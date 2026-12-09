import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import { resetDesktopSurfaceRegistryForTests } from '../src/core/plugins/DesktopSurfaceRegistry';
import { resetDesktopChromeRegistryForTests } from '../src/core/plugins/DesktopChromeRegistry';
import {
  registerBackendKernelTransport,
  resetBackendKernelBridgeForTests,
  type BackendKernelSnapshot,
} from '../src/core/plugins/BackendKernelSyncBridge';
import { PluginKernelManagerPanel } from '../src/presentation/zones/plugins/PluginKernelManagerPanel';

describe('Onda 9 — PluginKernelManagerPanel Health Summary & Live Search', () => {
  afterEach(() => {
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
    resetDesktopChromeRegistryForTests();
    resetBackendKernelBridgeForTests();
  });

  it('displays health summary and filters desktop & backend plugins via search input', async () => {
    registerBuiltinDesktopSurfacePlugins();

    const backendSnapshot: BackendKernelSnapshot = {
      totalPlugins: 2,
      activeCount: 1,
      plugins: [
        {
          id: 'zavorth.core.memory',
          name: 'Memory Manager',
          version: '1.0.0',
          state: 'active',
          providedServices: ['memory.manager'],
        },
        {
          id: 'zavorth.core.broken',
          name: 'Broken Plugin',
          version: '1.0.0',
          state: 'failed',
          providedServices: [],
          lastError: 'Simulated failure',
        },
      ],
    };

    registerBackendKernelTransport({
      getSnapshot: async () => backendSnapshot,
      togglePlugin: async () => backendSnapshot,
      reloadPlugin: async () => backendSnapshot,
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root | null = null;
    await act(async () => {
      root = createRoot(container);
      root.render(
        <I18nProvider locale="en">
          <PluginKernelManagerPanel />
        </I18nProvider>,
      );
    });

    const summary = container.querySelector('[data-testid="plugin-kernel-health-summary"]');
    expect(summary?.textContent).toContain('Backend: 1/2');
    expect(summary?.textContent).toContain('Failed: 1');

    expect(
      container.querySelector('[data-testid="backend-kernel-plugin-row-zavorth.core.memory"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="backend-kernel-plugin-row-zavorth.core.broken"]'),
    ).not.toBeNull();

    const searchInput = container.querySelector(
      '[data-testid="plugin-kernel-search-input"]',
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(searchInput, 'memory');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(
      container.querySelector('[data-testid="backend-kernel-plugin-row-zavorth.core.memory"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="backend-kernel-plugin-row-zavorth.core.broken"]'),
    ).toBeNull();

    await act(async () => {
      root?.unmount();
    });
    container.remove();
  });
});
