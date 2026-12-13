// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts';

const terminalHarness = vi.hoisted(() => ({
  instances: [] as Array<{ options: { fontFamily?: string } }>,
  fit: vi.fn(),
}));

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    readonly cols = 80;
    readonly rows = 24;
    readonly options: { fontFamily?: string };

    constructor(options: { fontFamily?: string }) {
      this.options = { ...options };
      terminalHarness.instances.push(this);
    }

    loadAddon(): void {}
    open(): void {}
    write(): void {}
    writeln(): void {}
    onData(): void {}
    dispose(): void {}
    clear(): void {}
    selectAll(): void {}
    getSelection(): string { return ''; }
    clearSelection(): void {}
  },
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit = terminalHarness.fit;
  },
}));

import { TerminalPane } from '../src/presentation/zones/workspace/TerminalPane';
import {
  resolveTerminalFontFamily,
  startTypographyPreferenceSync,
} from '../src/core/settings/DomainRuntimeConsumers';
import {
  readScopedSetting,
  setActiveProfileId,
  writeScopedSetting,
} from '../src/core/settings/ScopedSettingsStore';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import {
  applyCustomTheme,
  customThemeStore,
} from '../src/core/theme/CustomThemeBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let stopTypography: (() => void) | null = null;
let ipcInvoke: ReturnType<typeof vi.fn>;

class ResizeObserverMock {
  observe(): void {}
  disconnect(): void {}
}

function changeSelect(container: HTMLElement, key: string, value: string): void {
  const select = container.querySelector(`[data-testid="setting-input-${key}"]`) as HTMLSelectElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  setValue.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  setActiveProfileId('default');
  document.documentElement.style.removeProperty('--zv-font-sans');
  document.documentElement.style.removeProperty('--zv-font-mono');
  terminalHarness.instances.length = 0;
  terminalHarness.fit.mockClear();
  ipcInvoke = vi.fn(async () => null);
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke,
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterEach(() => {
  stopTypography?.();
  stopTypography = null;
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  window.zavorthDesktop = originalDesktop;
  setRendererGatewayClient(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('chat and terminal typography runtime preferences', () => {
  it('rehydrates profile fonts and preserves them over subsequent theme font writes', async () => {
    writeScopedSetting('chat.font_family', 'georgia', { scope: 'profile', profileId: 'default' });
    writeScopedSetting('chat.terminal_font', 'fira', { scope: 'profile', profileId: 'default' });
    writeScopedSetting('chat.font_family', 'inter', { scope: 'profile', profileId: 'other' });
    writeScopedSetting('chat.terminal_font', 'consolas', { scope: 'profile', profileId: 'other' });

    stopTypography = startTypographyPreferenceSync();
    expect(document.documentElement.style.getPropertyValue('--zv-font-sans')).toContain('Georgia');
    expect(document.documentElement.style.getPropertyValue('--zv-font-mono')).toContain('Fira Code');

    setActiveProfileId('other');
    expect(document.documentElement.style.getPropertyValue('--zv-font-sans')).toContain('Inter');
    expect(document.documentElement.style.getPropertyValue('--zv-font-mono')).toContain('Consolas');

    applyCustomTheme({
      ...customThemeStore.get(),
      mode: 'dark',
      font: 'JetBrains Mono',
    });
    await Promise.resolve();

    expect(document.documentElement.style.getPropertyValue('--zv-font-sans')).toContain('Inter');
    expect(document.documentElement.style.getPropertyValue('--zv-font-sans')).not.toContain('JetBrains Mono');
    expect(document.documentElement.style.getPropertyValue('--zv-font-mono')).toContain('Consolas');
  });

  it('updates the existing xterm font after a profile switch without restarting the PTY', async () => {
    writeScopedSetting('chat.terminal_font', 'fira', { scope: 'profile', profileId: 'default' });
    writeScopedSetting('chat.terminal_font', 'consolas', { scope: 'profile', profileId: 'other' });
    stopTypography = startTypographyPreferenceSync();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);
    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <TerminalPane />
        </I18nProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });

    expect(terminalHarness.instances).toHaveLength(1);
    const terminal = terminalHarness.instances[0]!;
    expect(terminal.options.fontFamily).toBe(resolveTerminalFontFamily('fira'));
    const initialFitCalls = terminalHarness.fit.mock.calls.length;

    act(() => setActiveProfileId('other'));

    expect(terminalHarness.instances).toHaveLength(1);
    expect(terminal.options.fontFamily).toBe(resolveTerminalFontFamily('consolas'));
    expect(terminalHarness.fit.mock.calls.length).toBe(initialFitCalls + 1);
    expect(ipcInvoke.mock.calls.filter(([channel]) => channel === IPC_CHANNELS.TERMINAL_START)).toHaveLength(1);
  });

  it('restores the previous live and persisted fonts when Gateway synchronization rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeScopedSetting('chat.font_family', 'system', { scope: 'profile', profileId: 'default' });
    writeScopedSetting('chat.terminal_font', 'jetbrains', { scope: 'profile', profileId: 'default' });
    stopTypography = startTypographyPreferenceSync();
    setRendererGatewayClient({
      state: 'connected',
      setRuntimeConfig: vi.fn(async () => { throw new Error('Gateway rejected font config'); }),
    } as unknown as GatewayClient);

    const definition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'chat')!;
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

    await act(async () => {
      changeSelect(container, 'chat.font_family', 'georgia');
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.documentElement.style.getPropertyValue('--zv-font-sans')).toContain('system-ui');
    expect(readScopedSetting('chat.font_family', 'system', { scope: 'profile' })).toBe('system');
    expect((container.querySelector('[data-testid="setting-input-chat.font_family"]') as HTMLSelectElement).value).toBe('system');

    await act(async () => {
      changeSelect(container, 'chat.terminal_font', 'consolas');
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.documentElement.style.getPropertyValue('--zv-font-mono')).toContain('JetBrains Mono');
    expect(readScopedSetting('chat.terminal_font', 'jetbrains', { scope: 'profile' })).toBe('jetbrains');
    expect((container.querySelector('[data-testid="setting-input-chat.terminal_font"]') as HTMLSelectElement).value).toBe('jetbrains');
    expect(container.querySelector('[data-testid="settings-persist-error"]')).not.toBeNull();
  });
});
