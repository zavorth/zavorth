// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import { IPC_CHANNELS, type TerminalBackendsHostResponse } from '../src/core/contracts/IpcContracts';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';
import {
  readScopedSetting,
  setActiveProfileId,
  writeScopedSetting,
} from '../src/core/settings/ScopedSettingsStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let ipcInvoke: ReturnType<typeof vi.fn>;

function renderPanel(id: string): HTMLElement {
  const definition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === id);
  if (!definition) throw new Error(`Missing Settings panel: ${id}`);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={definition} />
      </I18nProvider>,
    );
  });
  return container;
}

function changeSelect(container: HTMLElement, key: string, value: string): void {
  const select = container.querySelector(`[data-testid="setting-input-${key}"]`) as HTMLSelectElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  setValue.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function shellResponse(active: 'bash' | 'pwsh'): TerminalBackendsHostResponse {
  return {
    active,
    backends: [
      {
        name: 'powershell',
        label: 'Windows PowerShell',
        description: 'powershell.exe',
        status: 'ready',
        active: active === 'bash',
      },
      {
        name: 'pwsh',
        label: 'PowerShell 7',
        description: 'pwsh.exe',
        status: 'ready',
        active: active === 'pwsh',
      },
      {
        name: 'bash',
        label: 'Git Bash',
        description: 'bash.exe',
        status: 'ready',
        active: active === 'bash',
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  setActiveProfileId('default');
  ipcInvoke = vi.fn(async () => null);
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke,
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Notification, session, and terminal Settings behavior', () => {
  it('keeps notification preferences global and does not emit fictitious Gateway config writes', async () => {
    const container = renderPanel('notifications');
    expect(container.querySelector('[data-testid="scope-profile-notifications"]')).toBeNull();
    const toggle = container.querySelector(
      '[data-testid="setting-input-notifications.turn_complete"]',
    ) as HTMLInputElement;

    await act(async () => {
      toggle.click();
      await Promise.resolve();
    });

    expect(toggle.checked).toBe(false);
    expect(readScopedSetting('notifications.turn_complete', true, { scope: 'global' })).toBe(false);
    expect(readScopedSetting('notifications.approval_required', true, { scope: 'global' })).toBe(true);
    expect(ipcInvoke).not.toHaveBeenCalled();
  });

  it('keeps unsupported session controls disabled without writing settings or runtime config', () => {
    const container = renderPanel('sessions');
    const autoSave = container.querySelector('[data-testid="setting-input-sessions.auto_save"]') as HTMLInputElement;
    const retention = container.querySelector('[data-testid="setting-input-sessions.retention_days"]') as HTMLInputElement;

    expect(autoSave.disabled).toBe(true);
    expect(retention.disabled).toBe(true);
    autoSave.click();
    retention.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ipcInvoke).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('rolls back a requested shell when the host confirms a different active fallback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeScopedSetting('terminal_backend.shell', 'powershell', { scope: 'global' });
    ipcInvoke.mockImplementation(async (channel: string) => channel === IPC_CHANNELS.TERMINAL_SELECT_BACKEND
      ? shellResponse('bash')
      : null);
    const container = renderPanel('terminal-backend');

    await act(async () => {
      changeSelect(container, 'terminal_backend.shell', 'pwsh');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const select = container.querySelector('[data-testid="setting-input-terminal_backend.shell"]') as HTMLSelectElement;
    expect(select.value).toBe('powershell');
    expect(readScopedSetting('terminal_backend.shell', 'powershell', { scope: 'global' })).toBe('powershell');
    expect(container.querySelector('[data-testid="settings-persist-error"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="scope-profile-terminal-backend"]')).toBeNull();
  });

  it('persists a shell only after the host confirms that exact backend is ready and active', async () => {
    writeScopedSetting('terminal_backend.shell', 'powershell', { scope: 'global' });
    ipcInvoke.mockImplementation(async (channel: string) => channel === IPC_CHANNELS.TERMINAL_SELECT_BACKEND
      ? shellResponse('pwsh')
      : null);
    const container = renderPanel('terminal-backend');

    await act(async () => {
      changeSelect(container, 'terminal_backend.shell', 'pwsh');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(readScopedSetting('terminal_backend.shell', 'powershell', { scope: 'global' })).toBe('pwsh');
    expect((container.querySelector('[data-testid="setting-input-terminal_backend.shell"]') as HTMLSelectElement).value)
      .toBe('pwsh');
    expect(container.querySelector('[data-testid="settings-persist-error"]')).toBeNull();
    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.TERMINAL_SELECT_BACKEND, { backend: 'pwsh' });
  });
});
