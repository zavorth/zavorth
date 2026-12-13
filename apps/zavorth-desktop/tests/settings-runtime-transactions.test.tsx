// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import { IPC_CHANNELS, type GatewaySwitchResult } from '../src/core/contracts/IpcContracts';
import {
  effortLevelStore,
  permissionModeStore,
  updateEffortLevel,
  updatePermissionMode,
} from '../src/core/session/SessionBus';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
  type DomainPanelDefinition,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';
import {
  readScopedSetting,
  setActiveProfileId,
  writeScopedSetting,
} from '../src/core/settings/ScopedSettingsStore';
import { gatewayStatusStore } from '../src/core/shell/LayoutBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;

beforeEach(() => {
  localStorage.clear();
  setActiveProfileId('default');
  effortLevelStore.set('medium');
  permissionModeStore.set('Workspace Auto');
  gatewayStatusStore.set({
    connected: true,
    url: 'ws://127.0.0.1:18789',
    activePort: 18789,
    mode: 'live-gateway',
    profileName: 'default',
  });
  ipcInvoke = async () => true;
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: (channel, ...args) => ipcInvoke(channel, ...args),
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

function renderPanel(id: string): HTMLElement {
  const definition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === id);
  if (!definition) throw new Error(`Missing panel definition: ${id}`);
  return renderDefinition(definition);
}

function renderDefinition(definition: DomainPanelDefinition): HTMLElement {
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

describe('Settings authoritative runtime transactions', () => {
  it('rolls back optimistic effort and permission changes when native IPC rejects or returns false', async () => {
    ipcInvoke = async (channel) => {
      if (channel === IPC_CHANNELS.RUNTIME_SET_EFFORT) throw new Error('IPC disconnected');
      return false;
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(updateEffortLevel('xhigh')).resolves.toBe(false);
    expect(effortLevelStore.get()).toBe('medium');

    await expect(updatePermissionMode('Plan Only')).resolves.toBe(false);
    expect(permissionModeStore.get()).toBe('Workspace Auto');
  });

  it('keeps an async effort edit pending and persists it only after gateway confirmation', async () => {
    const confirmation = deferred<boolean>();
    ipcInvoke = async (channel) => channel === IPC_CHANNELS.RUNTIME_SET_EFFORT
      ? confirmation.promise
      : true;
    writeScopedSetting('chat.effort_level', 'medium', { scope: 'profile', profileId: 'default' });
    const container = renderPanel('chat');

    await act(async () => {
      changeSelect(container, 'chat.effort_level', 'xhigh');
      await Promise.resolve();
    });

    const pendingSelect = container.querySelector('[data-testid="setting-input-chat.effort_level"]') as HTMLSelectElement;
    expect(pendingSelect.disabled).toBe(true);
    expect(effortLevelStore.get()).toBe('xhigh');
    expect(readScopedSetting('chat.effort_level', 'medium', { scope: 'profile' })).toBe('medium');

    await act(async () => {
      confirmation.resolve(true);
      await confirmation.promise;
    });

    expect(readScopedSetting('chat.effort_level', 'medium', { scope: 'profile' })).toBe('xhigh');
    expect((container.querySelector('[data-testid="setting-input-chat.effort_level"]') as HTMLSelectElement).disabled).toBe(false);
    expect(container.querySelector('[data-testid="settings-persist-error"]')).toBeNull();
  });

  it('restores the previous effort and does not persist when the gateway rejects the change', async () => {
    ipcInvoke = async (channel) => channel === IPC_CHANNELS.RUNTIME_SET_EFFORT ? false : true;
    writeScopedSetting('chat.effort_level', 'medium', { scope: 'profile', profileId: 'default' });
    const container = renderPanel('chat');

    await act(async () => {
      changeSelect(container, 'chat.effort_level', 'xhigh');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(effortLevelStore.get()).toBe('medium');
    expect(readScopedSetting('chat.effort_level', 'medium', { scope: 'profile' })).toBe('medium');
    expect((container.querySelector('[data-testid="setting-input-chat.effort_level"]') as HTMLSelectElement).value).toBe('medium');
    expect(container.querySelector('[data-testid="settings-persist-error"]')?.textContent).toContain('Something went wrong');
  });

  it('does not persist a failed gateway endpoint switch and preserves the authoritative connection', async () => {
    ipcInvoke = async (channel): Promise<unknown> => {
      if (channel === IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT) {
        const result: GatewaySwitchResult = {
          ok: false,
          errorCode: 'gateway.connect_failed',
          status: gatewayStatusStore.get(),
        };
        return result;
      }
      return true;
    };
    const container = renderPanel('gateway');
    const input = container.querySelector('[data-testid="setting-input-gateway.url"]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

    await act(async () => {
      setValue.call(input, 'ws://127.0.0.1:19999');
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(gatewayStatusStore.get().url).toBe('ws://127.0.0.1:18789');
    expect(gatewayStatusStore.get().connected).toBe(true);
    expect(localStorage.getItem('zavorth.settings.gateway.url')).toBeNull();
    expect((container.querySelector('[data-testid="setting-input-gateway.url"]') as HTMLInputElement).value)
      .toBe('ws://127.0.0.1:18789');
    expect(container.querySelector('[data-testid="settings-persist-error"]')?.textContent).toContain('Something went wrong');
  });
});
