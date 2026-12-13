import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { watchDirectoriesDebounced } from '../electron/services/DesktopPluginHostService';
import {
  $forgeProposals,
  approveForgeProposal,
  proposeForgePlugin,
  resetForgeProposalsForTests,
  rollbackForgeProposal,
} from '../src/core/plugins/ForgeActionCardBridge';
import { desktopPluginKernel } from '../src/core/plugins/DesktopPluginKernel';
import {
  $pluginTabs,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';
import {
  resetDesktopSurfaceRegistryForTests,
} from '../src/core/plugins/DesktopSurfaceRegistry';
import { unloadDesktopRuntimePlugins } from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import { PluginKernelManagerPanel } from '../src/presentation/zones/plugins/PluginKernelManagerPanel';

describe('Phase 4 — Live Hot-Reload Watcher, PluginKernelManagerPanel & ForgeActionCardBridge', () => {
  const tempDirs: string[] = [];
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
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('proposes, approves (live mounts), and rolls back a forged plugin via ForgeActionCardBridge', async () => {
    const proposal = proposeForgePlugin({
      id: 'prop-1',
      slug: 'deploy-radar',
      title: 'Deploy Radar',
      description: 'Live deployment status',
      previewPlugin: {
        id: 'deploy-radar',
        name: 'Deploy Radar',
        version: '1.0.0',
        description: 'Live deployment status',
        pluginDir: '/plugins/deploy-radar',
        manifestPath: '/plugins/deploy-radar/zavorth.plugin.json',
        slots: [],
        tabs: [{ id: 'deploy-radar:tab', title: 'Deploy Radar', htmlContent: '<h1>Live</h1>' }],
      },
    });

    expect($forgeProposals.get()).toHaveLength(1);
    expect(proposal.status).toBe('pending');

    const approved = await approveForgeProposal('prop-1');
    expect(approved).toBe(true);
    expect($forgeProposals.get()[0]?.status).toBe('applied');
    expect($pluginTabs.get().some((t) => t.id === 'deploy-radar:tab')).toBe(true);

    const rolledBack = rollbackForgeProposal('prop-1');
    expect(rolledBack).toBe(true);
    expect($forgeProposals.get()[0]?.status).toBe('rolled-back');
    expect($pluginTabs.get().some((t) => t.id === 'deploy-radar:tab')).toBe(false);
  });

  it('renders PluginKernelManagerPanel and toggles plugin enable/disable live', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    desktopPluginKernel.register({
      id: 'demo.monitor',
      name: 'Demo Monitor',
      apply: () => {},
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <PluginKernelManagerPanel />
        </I18nProvider>,
      );
    });

    const row = container.querySelector('[data-testid="kernel-plugin-row-demo.monitor"]');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain('active');

    const toggleBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="kernel-plugin-toggle-demo.monitor"]',
    );
    await act(async () => {
      toggleBtn?.click();
    });
    expect(row?.textContent).toContain('disabled');

    await act(async () => {
      toggleBtn?.click();
    });
    expect(row?.textContent).toContain('active');
  });

  it('watches plugin directories with debounce and cleans up watchers cleanly', async () => {
    const watchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-watch-'));
    tempDirs.push(watchDir);

    let firedCount = 0;
    const stop = watchDirectoriesDebounced([watchDir], () => {
      firedCount += 1;
    }, 30);

    try {
      fs.writeFileSync(path.join(watchDir, 'zavorth.plugin.json'), '{"id":"a"}', 'utf8');
      await vi.waitFor(
        () => {
          expect(firedCount).toBeGreaterThanOrEqual(1);
        },
        { timeout: 2000, interval: 25 },
      );
    } finally {
      stop();
    }
  });
});
