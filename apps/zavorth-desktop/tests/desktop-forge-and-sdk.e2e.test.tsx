import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  registerBuiltinDesktopSurfacePlugins,
  resetBuiltinDesktopSurfacePluginsForTests,
} from '../src/core/plugins/BuiltinDesktopSurfacePlugins';
import {
  $registeredDesktopSurfaces,
  resetDesktopSurfaceRegistryForTests,
} from '../src/core/plugins/DesktopSurfaceRegistry';
import { resetDesktopChromeRegistryForTests } from '../src/core/plugins/DesktopChromeRegistry';
import { ingestForgeToolResult } from '../src/core/plugins/ForgeChatProposalParser';
import {
  approveForgeProposal,
  previewForgeProposalTab,
  resetForgeProposalsForTests,
  rollbackForgeProposal,
} from '../src/core/plugins/ForgeActionCardBridge';
import {
  $activePluginTabId,
  registerPluginTab,
} from '../src/core/plugins/PluginSlotRegistry';
import {
  handlePluginRpcRequest,
  injectPluginSdkIntoHtml,
} from '../src/core/plugins/PluginSdkRpcBridge';
import {
  registerBackendKernelTransport,
  resetBackendKernelBridgeForTests,
  type BackendKernelSnapshot,
} from '../src/core/plugins/BackendKernelSyncBridge';
import { PluginKernelManagerPanel } from '../src/presentation/zones/plugins/PluginKernelManagerPanel';
import { ForgeProposalCardDock } from '../src/presentation/zones/composer/ForgeProposalCardDock';

describe('Onda 3 E2E — Desktop Forge -> SDK RPC -> Surface/Chrome Governance -> Rollback', () => {
  afterEach(() => {
    resetForgeProposalsForTests();
    $activePluginTabId.set(null);
    resetBuiltinDesktopSurfacePluginsForTests();
    resetDesktopSurfaceRegistryForTests();
    resetDesktopChromeRegistryForTests();
    resetBackendKernelBridgeForTests();
  });

  it('completes full Desktop E2E flow across surfaces, Forge dock, SDK RPC, and backend governance UI', async () => {
    registerBuiltinDesktopSurfacePlugins();
    expect($registeredDesktopSurfaces.get().some((s) => s.id === 'marketplace')).toBe(true);
    expect($registeredDesktopSurfaces.get().some((s) => s.id === 'settings')).toBe(true);

    // 1. Ingest forged plugin proposal, approve it, and preview its tab
    const proposal = ingestForgeToolResult({
      toolName: 'zavorth_forge',
      result: JSON.stringify({
        ok: true,
        receiptId: 'onda3-rcpt',
        manifestPath: 'plugins/onda3-widget/zavorth.plugin.json',
        uiEntryPath: 'plugins/onda3-widget/ui.html',
      }),
    });
    expect(proposal).not.toBeNull();
    await approveForgeProposal('onda3-rcpt');

    const disposeTab = registerPluginTab({
      id: 'onda3-widget:tab',
      pluginId: 'onda3-widget',
      title: 'Onda 3 Widget',
      render: () => null,
    });
    expect(previewForgeProposalTab('onda3-rcpt')).toBe(true);
    expect($activePluginTabId.get()).toBe('onda3-widget:tab');

    // 2. Verify SDK injection and capability-checked RPC handling
    const htmlWithSdk = injectPluginSdkIntoHtml('<div>Onda 3</div>', 'onda3-widget', 'token-1');
    expect(htmlWithSdk).toContain('window.zavorth');

    const sendPrompt = vi.fn();
    const rpcAllowed = await handlePluginRpcRequest(
      'onda3-widget',
      ['chat.send'],
      {
        type: 'zavorth:plugin:rpc',
        requestId: 'req-1',
        method: 'chat.sendPrompt',
        params: { prompt: 'hello from plugin' },
      },
      { sendPrompt },
    );
    expect(rpcAllowed.ok).toBe(true);
    expect(sendPrompt).toHaveBeenCalledWith('hello from plugin');

    const rpcDenied = await handlePluginRpcRequest(
      'onda3-widget',
      ['chat.send'],
      {
        type: 'zavorth:plugin:rpc',
        requestId: 'req-2',
        method: 'surface.open',
        params: { surfaceId: 'settings' },
      },
      { sendPrompt },
    );
    expect(rpcDenied.ok).toBe(false);

    // 3. Render PluginKernelManagerPanel connected to backend governance transport & toggle a backend plugin
    let backendState: BackendKernelSnapshot = {
      totalPlugins: 1,
      activeCount: 1,
      plugins: [
        {
          id: 'zavorth.core.memory',
          name: 'Memory',
          version: '1.0.0',
          state: 'active',
          providedServices: ['memory.manager'],
        },
      ],
    };

    registerBackendKernelTransport({
      getSnapshot: async () => backendState,
      togglePlugin: async (pluginId, enabled) => {
        backendState = {
          totalPlugins: 1,
          activeCount: enabled ? 1 : 0,
          plugins: backendState.plugins.map((p) =>
            p.id === pluginId ? { ...p, state: enabled ? 'active' : 'disabled' } : p,
          ),
        };
        return backendState;
      },
      reloadPlugin: async () => backendState,
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root | null = null;
    await act(async () => {
      root = createRoot(container);
      root.render(
        <I18nProvider locale="en">
          <div>
            <ForgeProposalCardDock />
            <PluginKernelManagerPanel />
          </div>
        </I18nProvider>,
      );
    });

    const backendToggle = container.querySelector(
      '[data-testid="backend-kernel-plugin-toggle-zavorth.core.memory"]',
    ) as HTMLButtonElement | null;
    expect(backendToggle).not.toBeNull();

    await act(async () => {
      backendToggle?.click();
    });
    expect(backendState.activeCount).toBe(0);

    // 4. Rollback proposal cleanly
    expect(rollbackForgeProposal('onda3-rcpt')).toBe(true);

    await act(async () => {
      root?.unmount();
    });
    container.remove();
    disposeTab();
  });
});
