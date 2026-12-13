// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { I18nProvider, EN_MESSAGES } from '@zavorth/ui';

vi.mock('@xterm/xterm', () => ({
  Terminal: class MockTerminal {
    cols = 80;
    rows = 24;
    options: Record<string, unknown> = {};
    loadAddon(): void {}
    open(): void {}
    write(): void {}
    writeln(): void {}
    clear(): void {}
    selectAll(): void {}
    getSelection(): string {
      return '';
    }
    clearSelection(): void {}
    dispose(): void {}
    onData(): { dispose: () => void } {
      return { dispose: () => {} };
    }
  },
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class MockFitAddon {
    fit(): void {}
  },
}));

import { writeScopedSetting } from '@/core/settings/ScopedSettingsStore';
import { redactSecretsText } from '@/core/settings/DomainRuntimeConsumers';
import {
  credentialSubViewStore,
  openSettingsFromLink,
  settingsTabStore,
} from '@/core/settings/SettingsBus';
import { VaultSettingsPanel, classifyVaultKey } from '@/presentation/zones/settings/panels/VaultSettingsPanel';
import {
  activeWorkspaceStore,
  openProjectInTerminal,
  pendingTerminalCwdStore,
} from '@/core/session/SessionBus';
import type { WorkspaceProject } from '@/core/session/types';
import { rightRailOpenStore, rightRailTabStore } from '@/core/shell/LayoutBus';
import { DevPreviewPane } from '@/presentation/zones/workspace/DevPreviewPane';
import { TerminalPane } from '@/presentation/zones/workspace/TerminalPane';
import { IPC_CHANNELS, SECRET_IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';

const ALPHA_PROJECT: WorkspaceProject = {
  id: 'alpha',
  name: 'Alpha',
  path: 'C:\\projects\\alpha',
  createdAt: 1,
};

const BETA_PROJECT: WorkspaceProject = {
  id: 'beta',
  name: 'Beta',
  path: 'C:\\projects\\beta',
  createdAt: 2,
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class MockResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });
  }
  throw new Error('Timed out waiting for condition');
}

describe('F2 domain runtime consumers and Vault kview categorization', () => {
  const cleanups: Array<() => void> = [];
  const originalDesktop = window.zavorthDesktop;

  const mountNode = (ui: React.ReactElement): { container: HTMLElement; unmount: () => void } => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    act(() => {
      root.render(ui);
    });
    const unmount = () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    };
    cleanups.push(unmount);
    return { container, unmount };
  };

  beforeEach(() => {
    localStorage.clear();
    credentialSubViewStore.set('all');
    settingsTabStore.set('general');
    pendingTerminalCwdStore.set(null);
    activeWorkspaceStore.set(ALPHA_PROJECT);
    rightRailOpenStore.set(false);
    rightRailTabStore.set('files');
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
    window.zavorthDesktop = originalDesktop;
  });

  it('routes ?tab=vault&kview=tools|settings and filters categorized keys in VaultSettingsPanel', async () => {
    expect(classifyVaultKey('env:GITHUB_TOKEN')).toBe('tools');
    expect(classifyVaultKey('mcp:postgres:token')).toBe('tools');
    expect(classifyVaultKey('OPENAI_API_KEY')).toBe('settings');

    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: vi.fn(async (channel: string) => {
        if (channel === SECRET_IPC_CHANNELS.CAPABILITY) {
          return { available: true, backend: 'electron-safe-storage' };
        }
        if (channel === SECRET_IPC_CHANNELS.LIST) {
          return {
            ok: true,
            encrypted: true,
            keys: ['env:GITHUB_TOKEN', 'mcp:linear:apiKey', 'OPENAI_API_KEY'],
          };
        }
        return { ok: true };
      }),
      ipcSend: vi.fn(async () => {}),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
    } as never;

    window.history.replaceState(null, '', '?tab=vault&kview=tools');
    openSettingsFromLink();
    expect(settingsTabStore.get()).toBe('vault');
    expect(credentialSubViewStore.get()).toBe('tools');

    const { container } = mountNode(
      <I18nProvider locale="en" messages={EN_MESSAGES}>
        <VaultSettingsPanel />
      </I18nProvider>,
    );

    await waitForCondition(
      () => container.querySelector('[data-testid="vault-key-row-env:GITHUB_TOKEN"]') !== null,
    );
    expect(container.querySelector('[data-testid="vault-key-row-mcp:linear:apiKey"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vault-key-row-OPENAI_API_KEY"]')).toBeNull();

    const settingsBtn = container.querySelector('[data-testid="vault-kview-settings"]') as HTMLButtonElement;
    act(() => {
      settingsBtn.click();
    });
    await waitForCondition(
      () => container.querySelector('[data-testid="vault-key-row-OPENAI_API_KEY"]') !== null,
    );
    expect(container.querySelector('[data-testid="vault-key-row-env:GITHUB_TOKEN"]')).toBeNull();
    expect(window.location.search).toContain('kview=settings');
  });

  it('redacts known secret formats only when safety.redact_secrets is enabled', () => {
    writeScopedSetting('safety.redact_secrets', true, { scope: 'profile' });
    expect(redactSecretsText('token=sk-1234567890abcdef')).toBe('token=[REDACTED]');

    writeScopedSetting('safety.redact_secrets', false, { scope: 'profile' });
    expect(redactSecretsText('token=sk-1234567890abcdef')).toBe('token=sk-1234567890abcdef');
  });

  it('blocks private/loopback URLs in DevPreviewPane when browser.allow_private_urls is false', async () => {
    writeScopedSetting('browser.allow_private_urls', false, { scope: 'global' });
    const ipcInvoke = vi.fn(async () => ({ ok: true }));
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke,
      ipcSend: vi.fn(async () => {}),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
    } as never;

    const { container } = mountNode(
      <I18nProvider locale="en" messages={EN_MESSAGES}>
        <DevPreviewPane activeTab="feed" />
      </I18nProvider>,
    );

    const input = container.querySelector('[data-testid="browser-url-input"]') as HTMLInputElement;
    const btn = container.querySelector('[data-testid="browser-open-external"]') as HTMLButtonElement;

    const setReactInputValue = (el: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    act(() => {
      setReactInputValue(input, 'http://127.0.0.1:8080/admin');
    });
    act(() => {
      btn.click();
    });
    expect(ipcInvoke).not.toHaveBeenCalled();

    act(() => {
      setReactInputValue(input, 'https://example.com/docs');
    });
    act(() => {
      btn.click();
    });
    await waitForCondition(() => ipcInvoke.mock.calls.length > 0);
    expect(ipcInvoke).toHaveBeenCalledWith('zavorth:system:open-external', { url: 'https://example.com/docs' });
  });

  it('routes openProjectInTerminal to the visible Terminal rail with pending cwd instead of headless leak', () => {
    openProjectInTerminal('C:\\projects\\demo');
    expect(pendingTerminalCwdStore.get()).toBe('C:\\projects\\demo');
    expect(rightRailTabStore.get()).toBe('terminal');
    expect(rightRailOpenStore.get()).toBe(true);
  });

  it('keeps exactly 1 live session across openProjectInTerminal, rapid cwd switches, restart, and closes late stale starts on unmount', async () => {
    interface DeferredStart {
      readonly cwd: string | undefined;
      readonly sessionId: string;
      readonly resolve: (value: {
        sessionId: string;
        shell: string;
        cwd: string;
        degraded?: boolean;
        transport?: 'pty' | 'pipe';
      }) => void;
    }

    const pendingStarts: DeferredStart[] = [];
    const liveSessions = new Set<string>();
    let seq = 0;

    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: vi.fn((channel: string, payload?: unknown) => {
        if (channel === IPC_CHANNELS.TERMINAL_START) {
          const p = (payload ?? {}) as { cwd?: string };
          seq += 1;
          const sessionId = `sess-${seq}`;
          return new Promise((resolve) => {
            pendingStarts.push({
              cwd: p.cwd,
              sessionId,
              resolve: (val) => {
                liveSessions.add(val.sessionId);
                resolve(val);
              },
            });
          });
        }
        if (channel === IPC_CHANNELS.TERMINAL_CLOSE) {
          const p = payload as { sessionId: string };
          liveSessions.delete(p.sessionId);
          return Promise.resolve();
        }
        return Promise.resolve(null);
      }),
      ipcSend: vi.fn(async () => {}),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
    } as never;

    // 1. Mount while openProjectInTerminal has set a pending cwd -> starts ONCE (not twice on clear!).
    openProjectInTerminal('C:\\projects\\alpha');
    const { container, unmount } = mountNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <TerminalPane />
      </I18nProvider>,
    );

    expect(pendingTerminalCwdStore.get()).toBeNull();
    expect(pendingStarts).toHaveLength(1);
    expect(pendingStarts[0].cwd).toBe('C:\\projects\\alpha');

    // 2. Rapidly re-target via openProjectInTerminal + workspace switches before prior starts resolve.
    act(() => {
      openProjectInTerminal('C:\\projects\\beta');
    });
    act(() => {
      activeWorkspaceStore.set({ ...BETA_PROJECT, path: 'C:\\projects\\gamma' });
    });

    expect(pendingStarts).toHaveLength(3);

    // Resolve all three out of order (stale first, then latest, then middle).
    await act(async () => {
      pendingStarts[0].resolve({
        sessionId: pendingStarts[0].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\alpha',
      });
      await Promise.resolve();
    });
    expect(liveSessions.has('sess-1')).toBe(false);

    await act(async () => {
      pendingStarts[2].resolve({
        sessionId: pendingStarts[2].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\gamma',
        degraded: true,
        transport: 'pipe',
      });
      await Promise.resolve();
    });
    expect(Array.from(liveSessions)).toEqual(['sess-3']);
    expect(container.querySelector('[data-testid="terminal-transport-badge"]')?.textContent).toBe('pipe');

    await act(async () => {
      pendingStarts[1].resolve({
        sessionId: pendingStarts[1].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\beta',
      });
      await Promise.resolve();
    });
    expect(Array.from(liveSessions)).toEqual(['sess-3']);

    // 3. Restart while a second restart happens before the first finishes -> only 1 live session.
    const restartBtn = container.querySelector('[data-testid="terminal-restart-btn"]') as HTMLButtonElement;
    act(() => {
      restartBtn.click();
      restartBtn.click();
    });
    expect(pendingStarts).toHaveLength(5);
    expect(liveSessions.has('sess-3')).toBe(false);

    await act(async () => {
      pendingStarts[3].resolve({
        sessionId: pendingStarts[3].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\gamma',
      });
      pendingStarts[4].resolve({
        sessionId: pendingStarts[4].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\gamma',
      });
      await Promise.resolve();
    });
    expect(Array.from(liveSessions)).toEqual(['sess-5']);

    // 4. Trigger another start and unmount before it resolves -> late result is closed -> 0 live sessions.
    act(() => {
      restartBtn.click();
    });
    expect(pendingStarts).toHaveLength(6);
    unmount();
    expect(liveSessions.size).toBe(0);

    await act(async () => {
      pendingStarts[5].resolve({
        sessionId: pendingStarts[5].sessionId,
        shell: 'pwsh',
        cwd: 'C:\\projects\\gamma',
      });
      await Promise.resolve();
    });
    expect(liveSessions.size).toBe(0);
  });
});
