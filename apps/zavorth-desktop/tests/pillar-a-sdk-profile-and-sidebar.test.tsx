import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider, UnifiedSidebar } from '@zavorth/ui';
import {
  readDesktopPluginProfile,
  writeDesktopPluginProfile,
} from '../electron/services/DesktopPluginHostService';
import {
  $desktopPluginProfile,
  resetDesktopPluginProfileForTests,
  setPluginEnabledInProfile,
} from '../src/core/plugins/DesktopPluginProfileStore';
import {
  handlePluginRpcRequest,
  injectPluginSdkIntoHtml,
  type PluginSdkHostAdapters,
} from '../src/core/plugins/PluginSdkRpcBridge';
import {
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';
import {
  $pluginTabs,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';
import { resetDesktopSurfaceRegistryForTests } from '../src/core/plugins/DesktopSurfaceRegistry';

describe('Pillar A — Plugin SDK RPC, Persistent Profile & Dynamic Sidebar Nav', () => {
  const tempDirs: string[] = [];
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(async () => {
    unloadDesktopRuntimePlugins();
    desktopPluginKernel.reset();
    resetPluginRegistryForTests();
    resetDesktopSurfaceRegistryForTests();
    resetDesktopPluginProfileForTests();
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

  it('persists plugin enable/disable state to disk and restores it across restarts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-profile-'));
    tempDirs.push(tmpDir);
    const profilePath = path.join(tmpDir, 'desktop-plugin-profile.json');

    expect(readDesktopPluginProfile(profilePath).disabledPluginIds).toEqual([]);

    writeDesktopPluginProfile('zavorth.surface.kanban', false, profilePath);
    writeDesktopPluginProfile('acme.radar', false, profilePath);
    expect(readDesktopPluginProfile(profilePath).disabledPluginIds).toEqual([
      'acme.radar',
      'zavorth.surface.kanban',
    ]);

    writeDesktopPluginProfile('acme.radar', true, profilePath);
    expect(readDesktopPluginProfile(profilePath).disabledPluginIds).toEqual([
      'zavorth.surface.kanban',
    ]);
  });

  it('honors disabledPluginIds in DesktopPluginProfileStore when mounting runtime plugins', async () => {
    await setPluginEnabledInProfile('blocked-plugin', false);
    expect($desktopPluginProfile.get().disabledPluginIds).toContain('blocked-plugin');

    mountDiscoveredDesktopPlugins([
      {
        id: 'blocked-plugin',
        name: 'Blocked Plugin',
        version: '1.0.0',
        description: 'Should start disabled',
        pluginDir: '/plugins/blocked',
        manifestPath: '/plugins/blocked/zavorth.plugin.json',
        slots: [],
        tabs: [{ id: 'blocked:tab', title: 'Blocked', htmlContent: '<p>No</p>' }],
      },
      {
        id: 'enabled-plugin',
        name: 'Enabled Plugin',
        version: '1.0.0',
        description: 'Should start active',
        pluginDir: '/plugins/enabled',
        manifestPath: '/plugins/enabled/zavorth.plugin.json',
        slots: [],
        tabs: [{ id: 'enabled:tab', title: 'Enabled', htmlContent: '<p>Yes</p>' }],
      },
    ]);

    expect($pluginTabs.get().map((t) => t.id)).toEqual(['enabled:tab']);
  });

  it('enforces capability permissions on PluginSdkRpcBridge and injects window.zavorth SDK', async () => {
    const sentPrompts: string[] = [];
    const kv = new Map<string, unknown>();
    const host: PluginSdkHostAdapters = {
      getTheme: () => ({
        mode: 'dark',
        background: '#191918',
        foreground: '#ecebe8',
        accent: '#3b82f6',
        modId: null,
      }),
      getSession: () => ({ sessionId: 's1', title: 'Main', messageCount: 4 }),
      getWorkspace: () => ({ id: 'w1', name: 'Zavorth', path: '/repo' }),
      sendPrompt: (prompt) => {
        sentPrompts.push(prompt);
      },
      openSurface: () => {},
      showToast: () => {},
      storageGet: (pid, key) => kv.get(`${pid}:${key}`) ?? null,
      storageSet: (pid, key, val) => {
        kv.set(`${pid}:${key}`, val);
      },
    };

    // Unprivileged plugin: theme.get allowed, chat.sendPrompt denied
    const themeRes = await handlePluginRpcRequest(
      'ui-only',
      [],
      { type: 'zavorth:plugin:rpc', requestId: 'r1', method: 'theme.get' },
      host,
    );
    expect(themeRes.ok).toBe(true);

    const deniedRes = await handlePluginRpcRequest(
      'ui-only',
      ['session.read'],
      { type: 'zavorth:plugin:rpc', requestId: 'r2', method: 'chat.sendPrompt', params: { prompt: 'hi' } },
      host,
    );
    expect(deniedRes.ok).toBe(false);
    expect(deniedRes.error).toContain('CAPABILITY_DENIED');
    expect(sentPrompts).toEqual([]);

    // Privileged plugin: chat.send + storage work and stay scoped per pluginId
    const allowedRes = await handlePluginRpcRequest(
      'deploy-bot',
      ['chat.send', 'storage'],
      { type: 'zavorth:plugin:rpc', requestId: 'r3', method: 'chat.sendPrompt', params: { prompt: 'Run checks' } },
      host,
    );
    expect(allowedRes.ok).toBe(true);
    expect(sentPrompts).toEqual(['Run checks']);

    await handlePluginRpcRequest(
      'deploy-bot',
      ['storage'],
      { type: 'zavorth:plugin:rpc', requestId: 'r4', method: 'storage.set', params: { key: 'filter', value: 'prod' } },
      host,
    );
    const stored = await handlePluginRpcRequest(
      'deploy-bot',
      ['storage'],
      { type: 'zavorth:plugin:rpc', requestId: 'r5', method: 'storage.get', params: { key: 'filter' } },
      host,
    );
    expect(stored.data).toBe('prod');

    const injected = injectPluginSdkIntoHtml('<html><head><title>Test</title></head><body></body></html>');
    expect(injected).toContain('window.zavorth');
    expect(injected).toContain('zavorth:plugin:rpc');
  });

  it('renders dynamic pluginNavItems in UnifiedSidebar without removing built-in navigation', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const selected: string[] = [];

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <UnifiedSidebar
            sessions={[]}
            activeSessionId=""
            onSelectSession={() => {}}
            onNewSession={() => {}}
            onOpenMarketplace={() => {}}
            onOpenScheduled={() => {}}
            onOpenRooms={() => {}}
            pluginNavItems={[
              {
                id: 'plugin:release-radar:tab',
                title: 'Release Radar',
                isActive: false,
                onSelect: () => selected.push('plugin:release-radar:tab'),
              },
            ]}
          />
        </I18nProvider>,
      );
    });

    // Built-in entries remain intact
    expect(container.querySelector('[data-testid="nav-rooms"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="nav-scheduled"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="nav-marketplace"]')).not.toBeNull();

    // Dynamic plugin nav item renders and triggers selection
    const pluginBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="nav-plugin-surface-plugin:release-radar:tab"]',
    );
    expect(pluginBtn).not.toBeNull();
    expect(pluginBtn?.textContent).toContain('Release Radar');

    await act(async () => {
      pluginBtn?.click();
    });
    expect(selected).toEqual(['plugin:release-radar:tab']);
  });
});
