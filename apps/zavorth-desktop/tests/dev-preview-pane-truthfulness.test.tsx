// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { SessionSummary } from '@zavorth/gateway-client-core';
import { DevPreviewPane, type RightRailTab } from '../src/presentation/zones/workspace/DevPreviewPane';
import {
  chatSessionIdStore,
  gatewaySessionsStore,
  sessionUsageTelemetryStore,
} from '../src/core/gateway/GatewayStores';
import { statusStackGroupsStore } from '../src/core/shell/LayoutBus';
import {
  systemInfoStatusStore,
  systemInfoStore,
} from '../src/core/settings/SettingsBus';
import {
  isLoadingDiffStore,
  workspaceDiffErrorStore,
  workspaceDiffStore,
  workspaceDiffUnavailableStore,
} from '../src/core/workspace/WorkspaceFilesBus';
import { IPC_CHANNELS } from '../electron/bridge/IpcContracts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let ipcInvoke: ReturnType<typeof vi.fn>;

function renderPane(activeTab: RightRailTab, onTabChange = vi.fn()): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <DevPreviewPane activeTab={activeTab} onTabChange={onTabChange} />
      </I18nProvider>,
    );
  });
  return container;
}

function setInput(container: HTMLElement, testId: string, value: string): void {
  const input = container.querySelector(`[data-testid="${testId}"]`) as HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function clickExternalOpen(container: HTMLElement): Promise<void> {
  const button = container.querySelector('[data-testid="browser-open-external"]') as HTMLButtonElement;
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
}

function realSession(workspace: string | null): SessionSummary {
  return {
    id: 'session-real' as SessionSummary['id'],
    title: 'Real session',
    kind: 'chat',
    status: 'active',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 3,
    workspace,
  };
}

beforeEach(() => {
  ipcInvoke = vi.fn(async () => null);
  window.zavorthDesktop = undefined;
  chatSessionIdStore.set(null);
  gatewaySessionsStore.set([]);
  sessionUsageTelemetryStore.set(null);
  statusStackGroupsStore.set([]);
  systemInfoStore.set(null);
  systemInfoStatusStore.set('unavailable');
  workspaceDiffStore.set(null);
  workspaceDiffErrorStore.set(null);
  workspaceDiffUnavailableStore.set(false);
  isLoadingDiffStore.set(false);
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('DevPreview Browser and Session truthfulness', () => {
  it('renders an honest unavailable Browser without fabricated feed, health, navigation, or picker controls', () => {
    const container = renderPane('feed');

    expect(container.querySelector('[data-testid="browser-preview-unavailable"]')?.textContent)
      .toContain('Unavailable');
    expect((container.querySelector('[data-testid="browser-url-input"]') as HTMLInputElement).value).toBe('');
    for (const fabricated of [
      'WINFUT', 'PETR4', 'Quantitative Market Feed', 'Connected', '200 OK', 'Realtime',
      'localhost:5174/feed', 'Click an element to pick',
    ]) {
      expect(container.textContent).not.toContain(fabricated);
    }
    for (const unsupportedTitle of ['Back', 'Forward', 'Reload', 'More options']) {
      expect(container.querySelector(`[title="${unsupportedTitle}"]`)).toBeNull();
    }
    expect(container.textContent).not.toContain('Pick');
  });

  it('opens only validated external URLs through native IPC', async () => {
    ipcInvoke = vi.fn(async () => ({ ok: true }));
    window.zavorthDesktop = {
      platform: 'win32', version: 'test', ipcInvoke,
      ipcSend: async () => {}, ipcOn: () => () => {}, ipcOff: () => {},
    };
    const container = renderPane('feed');
    ipcInvoke.mockClear();

    setInput(container, 'browser-url-input', 'https://example.com/docs');
    await clickExternalOpen(container);

    expect(ipcInvoke).toHaveBeenCalledExactlyOnceWith(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
      url: 'https://example.com/docs',
    });
    expect(container.querySelector('[data-testid="browser-external-error"]')).toBeNull();
  });

  it('blocks malformed, credentialed, file, and JavaScript URLs before IPC and reports native failure', async () => {
    const container = renderPane('feed');

    for (const url of [
      'not a URL',
      'file:///C:/secret.txt',
      'javascript:alert(1)',
      'https://user:password@example.com/result',
    ]) {
      setInput(container, 'browser-url-input', url);
      await clickExternalOpen(container);
      expect(container.querySelector('[data-testid="browser-external-error"]')?.textContent)
        .toContain('Invalid or blocked external URL.');
    }
    expect(ipcInvoke).not.toHaveBeenCalled();

    setInput(container, 'browser-url-input', '');
    await clickExternalOpen(container);
    expect(container.querySelector('[data-testid="browser-external-error"]')?.textContent)
      .toContain('Result destination URL is missing.');

    ipcInvoke = vi.fn(async () => ({ ok: false, error: 'open_failed' }));
    window.zavorthDesktop = {
      platform: 'win32', version: 'test', ipcInvoke,
      ipcSend: async () => {}, ipcOn: () => () => {}, ipcOff: () => {},
    };
    setInput(container, 'browser-url-input', 'http://127.0.0.1:4173/result');
    await clickExternalOpen(container);
    expect(container.querySelector('[data-testid="browser-external-error"]')?.textContent)
      .toContain('Could not open external result.');
  });

  it('renders supplied authoritative host, workspace, diff, usage, and subagent facts', () => {
    systemInfoStore.set({
      platform: 'Windows', architecture: '64-bit', electronVersion: 'test', appVersion: 'test',
    });
    systemInfoStatusStore.set('ready');
    chatSessionIdStore.set('session-real');
    gatewaySessionsStore.set([realSession('C:/repo')]);
    workspaceDiffStore.set({
      branch: 'feature/f2',
      totalAdditions: 7,
      totalDeletions: 3,
      files: [
        { file: 'a.ts', additions: 4, deletions: 2, hunks: [] },
        { file: 'b.ts', additions: 3, deletions: 1, hunks: [] },
      ],
    });
    sessionUsageTelemetryStore.set({
      inputTokens: 1_000,
      outputTokens: 234,
      totalTokens: 1_234,
      estimatedCostUsd: null,
      tokensPerSecond: 42.5,
      cacheHitRate: 87,
    });
    statusStackGroupsStore.set([{
      kind: 'subagents',
      title: 'Subagents',
      items: [
        { id: 'worker-a', label: 'Worker A', status: 'done' },
        { id: 'worker-b', label: 'Worker B', status: 'running' },
      ],
    }]);
    const onTabChange = vi.fn();
    const container = renderPane('session', onTabChange);

    expect(container.querySelector('[data-testid="session-system-info"]')?.textContent).toContain('Windows · 64-bit');
    expect(container.querySelector('[data-testid="session-workspace"]')?.textContent).toContain('C:/repo');
    expect(container.querySelector('[data-testid="session-branch"]')?.textContent).toContain('feature/f2');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('+7');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('−3');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('2 files');
    expect(container.querySelector('[data-testid="session-usage"]')?.textContent).toContain('1,234');
    expect(container.querySelector('[data-testid="session-usage"]')?.textContent).toContain('42.5 tok/s');
    expect(container.querySelector('[data-testid="session-usage"]')?.textContent).toContain('87%');
    expect(container.querySelector('[data-testid="session-subagents"]')?.textContent).toContain('Worker A');
    expect(container.querySelector('[data-testid="session-subagents"]')?.textContent).toContain('Worker B');
    expect(container.textContent).toContain('1 completed');
    for (const fabricated of ['915K', '94%', '12%', 'Atlas', 'Pulse', 'Scout', '+4', '−2']) {
      expect(container.textContent).not.toContain(fabricated);
    }

    const review = container.querySelector('[data-testid="session-review-changes"]') as HTMLButtonElement;
    act(() => review.click());
    expect(onTabChange).toHaveBeenCalledExactlyOnceWith('changes');
  });

  it('distinguishes unavailable or failed facts from a legitimate empty diff', () => {
    chatSessionIdStore.set('session-real');
    gatewaySessionsStore.set([realSession('C:/repo')]);
    workspaceDiffErrorStore.set('git diff exited with code 128');
    const container = renderPane('session');

    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('Unavailable');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).not.toContain('0 files');
    expect(container.querySelector('[data-testid="session-usage"]')?.textContent).toContain('Unavailable');
    expect(container.querySelector('[data-testid="session-subagents"]')?.textContent).toContain('Nothing here yet');
    expect(container.textContent).not.toContain('Atlas');

    act(() => {
      workspaceDiffErrorStore.set(null);
      workspaceDiffStore.set({ branch: 'main', files: [], totalAdditions: 0, totalDeletions: 0 });
    });
    expect(container.querySelector('[data-testid="session-branch"]')?.textContent).toContain('main');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('+0');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('−0');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).toContain('0 files');
    expect(container.querySelector('[data-testid="session-diff"]')?.textContent).not.toContain('Unavailable');
  });
});
