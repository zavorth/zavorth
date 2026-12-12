// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

const mocks = vi.hoisted(() => ({
  togglePinSession: vi.fn(),
  deleteSession: vi.fn(),
  setActiveSession: vi.fn(),
  loadSystemInfo: vi.fn(async () => undefined),
  checkForUpdates: vi.fn(async () => ({ status: 'up-to-date' as const })),
  fetchGatewayHttpJson: vi.fn(async () => ({ ok: true, status: 200, data: { backups: [] } })),
}));

vi.mock('@/core/session/SessionBus', async () => {
  const { atom } = await import('nanostores');
  return {
    sessionsStore: atom([
      {
        id: 's-alpha',
        title: 'Alpha session',
        isPinned: false,
        createdAt: 1000,
        updatedAt: 2000,
        messages: [],
        subagents: [],
        activeTasks: [],
      },
      {
        id: 's-beta',
        title: 'Beta session',
        isPinned: true,
        createdAt: 1000,
        updatedAt: 3000,
        messages: [],
        subagents: [],
        activeTasks: [],
      },
    ]),
    togglePinSession: mocks.togglePinSession,
    deleteSession: mocks.deleteSession,
    setActiveSession: mocks.setActiveSession,
  };
});

vi.mock('@/core/settings/SettingsBus', async () => {
  const { atom } = await import('nanostores');
  return {
    systemInfoStore: atom({
      appVersion: '2.0.0',
      platform: 'win32',
      architecture: '64-bit',
      electronVersion: '31.0.0',
    }),
    systemInfoStatusStore: atom('ready'),
    loadSystemInfo: mocks.loadSystemInfo,
  };
});

vi.mock('@/core/settings/updaterClient', () => ({
  checkForUpdates: mocks.checkForUpdates,
}));

vi.mock('@/core/gateway/gatewayHttpClient', () => ({
  fetchGatewayHttpJson: mocks.fetchGatewayHttpJson,
}));

vi.mock('@/presentation/zones/usage/UsageAndCostsView', () => ({
  UsageAndCostsView: () => <div data-testid="usage-stub">Usage stub</div>,
}));

import { CommandCenterView } from '@/presentation/zones/command-center/CommandCenterView';
import { rendererLogger } from '@/core/logging/rendererLogger';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function renderCommandCenter(onClose: () => void = vi.fn()): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <CommandCenterView onClose={onClose} />
      </I18nProvider>,
    );
  });
  return container;
}

async function flush(times = 4): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function buttonByTestIdOrLabel(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  const els = [...container.querySelectorAll('button')];
  return els.find(
    (b) =>
      (b.getAttribute('aria-label') ?? '').toLowerCase().includes(label.toLowerCase()) ||
      (b.title ?? '').toLowerCase().includes(label.toLowerCase()) ||
      (b.textContent ?? '').toLowerCase().includes(label.toLowerCase()),
  ) as HTMLButtonElement | undefined;
}

function click(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
});

describe('CommandCenterView (legacy parity)', () => {
  it('lists sessions sorted by last update and opens on row click', async () => {
    const onClose = vi.fn();
    const container = renderCommandCenter(onClose);
    await flush();

    const rows = container.querySelectorAll('[data-testid="command-center-session-row"]');
    expect(rows.length).toBe(2);
    // Beta has the newer updatedAt, so it sorts first.
    expect(rows[0]?.textContent).toContain('Beta session');

    const openButton = [...rows[0]!.querySelectorAll('button')][0]!;
    click(openButton);
    expect(mocks.setActiveSession).toHaveBeenCalledWith('s-beta');
    expect(onClose).toHaveBeenCalled();
  });

  it('pins a session via the row action', async () => {
    const container = renderCommandCenter();
    await flush();

    const pinButton = buttonByTestIdOrLabel(container, 'Pin');
    expect(pinButton).toBeDefined();
    click(pinButton!);
    expect(mocks.togglePinSession).toHaveBeenCalled();
  });

  it('requires inline confirmation before deleting a session', async () => {
    const container = renderCommandCenter();
    await flush();

    const deleteButton = buttonByTestIdOrLabel(container, 'Delete');
    expect(deleteButton).toBeDefined();
    click(deleteButton!);
    await flush();

    expect(container.querySelector('[data-testid="command-center-delete-confirm"]')).not.toBeNull();
    expect(mocks.deleteSession).not.toHaveBeenCalled();

    const confirmButton = buttonByTestIdOrLabel(container, 'Confirm');
    expect(confirmButton).toBeDefined();
    click(confirmButton!);
    expect(mocks.deleteSession).toHaveBeenCalledWith('s-beta');
  });

  it('shows system info and renderer log entries on the System tab', async () => {
    rendererLogger.info('probe-log-line');
    const container = renderCommandCenter();
    await flush();

    const systemTab = buttonByTestIdOrLabel(container, 'System & Host Controls');
    expect(systemTab).toBeDefined();
    click(systemTab!);
    await flush();

    expect(container.querySelector('[data-testid="command-center-logs"]')?.textContent).toContain('probe-log-line');
    expect(container.textContent).toContain('2.0.0');
  });

  it('checks for updates from the System tab', async () => {
    const container = renderCommandCenter();
    await flush();

    click(buttonByTestIdOrLabel(container, 'System & Host Controls')!);
    await flush();
    const updateButton = buttonByTestIdOrLabel(container, 'Check updates');
    expect(updateButton).toBeDefined();
    click(updateButton!);
    await flush();

    expect(mocks.checkForUpdates).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="command-center-update-result"]')?.textContent).toContain('Up to date');
  });

  it('embeds the usage view on the Usage tab', async () => {
    const container = renderCommandCenter();
    await flush();

    click(buttonByTestIdOrLabel(container, 'Usage & Costs')!);
    await flush();
    expect(container.querySelector('[data-testid="usage-stub"]')).not.toBeNull();
  });

  it('renders the maintenance doctor and backup sections', async () => {
    const container = renderCommandCenter();
    await flush();

    click(buttonByTestIdOrLabel(container, 'System Diagnostics')!);
    await flush();

    expect(container.querySelector('[data-testid="system-doctor-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="command-center-backups"]')).not.toBeNull();
  });
});
