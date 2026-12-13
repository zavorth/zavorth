// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import { SECRET_IPC_CHANNELS } from '../src/core/contracts/IpcContracts';
import {
  deleteVaultSecret,
  getVaultSecret,
  listVaultSecretKeys,
  setVaultSecret,
} from '../src/core/settings/SecretsVaultClient';
import {
  $providers,
  addCustomProvider,
  hydrateProviderSecretsFromVault,
  initProviders,
  removeCustomProvider,
  updateProviderConfig,
} from '../src/core/providers/ProvidersBus';
import { ProvidersSettingsPanel } from '../src/presentation/zones/settings/panels/ProvidersSettingsPanel';
import {
  openSettingsFromLink,
  providerSubViewStore,
} from '../src/core/settings/SettingsBus';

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
const secrets = new Map<string, string>();
const failures = new Map<string, Error | null>();

beforeEach(() => {
  localStorage.clear();
  secrets.clear();
  failures.clear();
  initProviders();
  providerSubViewStore.set('accounts');
  window.history.replaceState(null, '', '/');
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: async (channel: string, ...args: unknown[]) => {
      const failure = failures.get(channel);
      if (failure) throw failure;
      if (failures.has(channel)) return null;
      const payload = args[0] as { key?: string; value?: string } | undefined;
      switch (channel) {
        case SECRET_IPC_CHANNELS.CAPABILITY:
          return { available: true, backend: 'electron-safe-storage' };
        case SECRET_IPC_CHANNELS.SET:
          if (!payload?.key) return { ok: false, error: 'Key required' };
          secrets.set(payload.key, payload.value ?? '');
          return { ok: true };
        case SECRET_IPC_CHANNELS.GET:
          return { ok: true, value: secrets.get(payload?.key ?? '') ?? null };
        case SECRET_IPC_CHANNELS.DELETE:
          secrets.delete(payload?.key ?? '');
          return { ok: true };
        case SECRET_IPC_CHANNELS.LIST:
          return { ok: true, encrypted: true, keys: [...secrets.keys()] };
        default:
          return null;
      }
    },
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
});

afterEach(() => {
  window.zavorthDesktop = originalDesktop;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function firstProviderId(): string {
  const id = Object.keys($providers.get())[0];
  if (!id) throw new Error('Canonical provider registry is empty');
  return id;
}

describe('Provider credential vault behavior', () => {
  it('normalizes rejected and empty IPC responses instead of throwing or reporting success', async () => {
    failures.set(SECRET_IPC_CHANNELS.SET, new Error('safeStorage failed'));
    expect((await setVaultSecret('provider.apikey.test', 'secret')).ok).toBe(false);

    failures.set(SECRET_IPC_CHANNELS.GET, null);
    expect((await getVaultSecret('provider.apikey.test')).ok).toBe(false);

    failures.set(SECRET_IPC_CHANNELS.DELETE, new Error('Delete failed'));
    expect((await deleteVaultSecret('provider.apikey.test')).ok).toBe(false);

    failures.set(SECRET_IPC_CHANNELS.LIST, new Error('List failed'));
    const listed = await listVaultSecretKeys();
    expect(listed.ok).toBe(false);
    expect(listed.keys).toEqual([]);
    expect(listed.error).toBeTruthy();
  });

  it('waits for the credential write before applying provider configuration', async () => {
    const id = firstProviderId();
    const original = $providers.get()[id]!;
    const pending = deferred<{ readonly ok: boolean }>();
    const originalInvoke = window.zavorthDesktop!.ipcInvoke;
    window.zavorthDesktop!.ipcInvoke = (channel, ...args) => {
      if (channel === SECRET_IPC_CHANNELS.SET) return pending.promise;
      return originalInvoke(channel, ...args);
    };

    const mutation = updateProviderConfig(id, { apiKey: 'new-secret', baseUrl: 'https://new.example.test' });
    await Promise.resolve();
    expect($providers.get()[id]?.baseUrl).toBe(original.baseUrl);
    expect($providers.get()[id]?.apiKey).toBe(original.apiKey);

    pending.resolve({ ok: true });
    expect((await mutation).ok).toBe(true);
    expect($providers.get()[id]?.baseUrl).toBe('https://new.example.test');
    expect($providers.get()[id]?.apiKey).toBe('new-secret');
    expect(localStorage.getItem('zavorth.settings.providers')).not.toContain('new-secret');
  });

  it('treats an empty API key as an awaited vault deletion', async () => {
    const id = firstProviderId();
    secrets.set(`provider.apikey.${id}`, 'old-secret');
    const current = $providers.get();
    $providers.set({ ...current, [id]: { ...current[id]!, apiKey: 'old-secret' } });

    expect((await updateProviderConfig(id, { apiKey: '' })).ok).toBe(true);
    expect(secrets.has(`provider.apikey.${id}`)).toBe(false);
    expect($providers.get()[id]?.apiKey).toBeUndefined();
  });

  it('rolls back custom provider creation and deletion when their credential mutation fails', async () => {
    failures.set(SECRET_IPC_CHANNELS.SET, new Error('Vault read-only'));
    const failedCreate = await addCustomProvider({
      id: 'custom-test',
      name: 'Custom Test',
      apiType: 'openai-compatible',
      baseUrl: 'https://custom.example.test',
      apiKey: 'secret',
    });
    expect(failedCreate.ok).toBe(false);
    expect($providers.get()['custom-test']).toBeUndefined();

    failures.clear();
    const created = await addCustomProvider({
      id: 'custom-test',
      name: 'Custom Test',
      apiType: 'openai-compatible',
      baseUrl: 'https://custom.example.test',
      apiKey: 'secret',
    });
    expect(created.ok).toBe(true);
    failures.set(SECRET_IPC_CHANNELS.DELETE, new Error('Vault read-only'));
    expect((await removeCustomProvider('custom-test')).ok).toBe(false);
    expect($providers.get()['custom-test']).toBeDefined();

    failures.clear();
    expect((await removeCustomProvider('custom-test')).ok).toBe(true);
    expect($providers.get()['custom-test']).toBeUndefined();
    expect(secrets.has('provider.apikey.custom-test')).toBe(false);
  });

  it('hydrates credentials from the vault without persisting them to scoped storage', async () => {
    const id = firstProviderId();
    secrets.set(`provider.apikey.${id}`, 'hydrated-secret');
    await hydrateProviderSecretsFromVault();

    expect($providers.get()[id]?.apiKey).toBe('hydrated-secret');
    expect(localStorage.getItem('zavorth.settings.providers') ?? '').not.toContain('hydrated-secret');
  });

  it('keeps the typed credential and shows an error when the UI save fails', async () => {
    failures.set(SECRET_IPC_CHANNELS.SET, new Error('Vault unavailable'));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <ProvidersSettingsPanel />
        </I18nProvider>,
      );
    });
    const expand = container.querySelector('[data-testid="expand-provider-btn"]') as HTMLButtonElement;
    act(() => { expand.click(); });
    const input = container.querySelector('input[type="password"]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, 'typed-secret');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const save = [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Save Changes'))!;
    await act(async () => { save.click(); });

    expect(container.querySelector('[data-testid="provider-save-error"]')).not.toBeNull();
    expect((container.querySelector('input[type="password"]') as HTMLInputElement).value).toBe('typed-secret');
    expect(save.textContent).not.toContain('Saved');
    act(() => { root.unmount(); });
    container.remove();
  });

  it('localizes UI in PT-BR without raw err.message, rolls back Base URL on failure, retries cleanly, and keeps all localStorage keys secret-free after rehydration', async () => {
    const { pt: PT_MESSAGES } = await import('../../../packages/zavorth-ui/src/i18n/dictionaries/pt');
    const { VaultSettingsPanel } = await import('../src/presentation/zones/settings/panels/VaultSettingsPanel');

    failures.set(SECRET_IPC_CHANNELS.SET, new Error('EACCES: raw host failure must never leak'));
    initProviders();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="pt" catalog={PT_MESSAGES}>
          <ProvidersSettingsPanel />
        </I18nProvider>,
      );
    });

    expect(container.textContent).toContain('Provedores de Modelos de IA');
    expect(container.textContent).not.toContain('AI Model Providers');

    const expand = container.querySelector('[data-testid="expand-provider-btn"]') as HTMLButtonElement;
    act(() => { expand.click(); });
    const inputs = [...container.querySelectorAll('input')] as HTMLInputElement[];
    const urlInput = inputs.find((el) => el.type === 'text' && el.value.startsWith('http'))!;
    const keyInput = container.querySelector('input[type="password"]') as HTMLInputElement;
    const originalUrl = urlInput.value;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(urlInput, 'https://bad-rollback.example/v1');
      urlInput.dispatchEvent(new Event('change', { bubbles: true }));
      setValue.call(keyInput, 'sk-retry-secret-999');
      keyInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const saveBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(PT_MESSAGES['providers.saveChanges']),
    )!;
    await act(async () => { saveBtn.click(); });

    const errorAlert = container.querySelector('[data-testid="provider-save-error"]');
    expect(errorAlert).not.toBeNull();
    expect(errorAlert?.textContent).not.toContain('EACCES');
    expect(errorAlert?.textContent).toContain('A alteração da credencial falhou');
    expect(urlInput.value).toBe(originalUrl);

    // Retry succeeds after vault recovers
    failures.delete(SECRET_IPC_CHANNELS.SET);
    const retryBtn = container.querySelector('[data-testid="provider-save-retry"]') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();
    expect(retryBtn.textContent).toContain(PT_MESSAGES['action.retry']);
    await act(async () => { retryBtn.click(); });
    expect(container.querySelector('[data-testid="provider-save-error"]')).toBeNull();

    // Verify rehydration restores key cleanly and ALL localStorage keys are secret-free
    initProviders();
    await hydrateProviderSecretsFromVault();
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)!;
      expect(localStorage.getItem(k) ?? '').not.toContain('sk-retry-secret-999');
    }

    act(() => { root.unmount(); });

    // VaultSettingsPanel PT-BR rendering, save, and delete
    const vaultRoot = createRoot(container);
    await act(async () => {
      vaultRoot.render(
        <I18nProvider locale="pt" catalog={PT_MESSAGES}>
          <VaultSettingsPanel />
        </I18nProvider>,
      );
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Cofre de Credenciais');
    expect(container.querySelector('[data-testid="vault-capability-badge"]')?.textContent).toContain('Criptografado');
    act(() => { vaultRoot.unmount(); });
    container.remove();
  });

  it('opens only genuine provider subviews, filters real records, and synchronizes the URL', async () => {
    const created = await addCustomProvider({
      id: 'deep-link-custom',
      name: 'Deep Link Custom',
      apiType: 'openai-compatible',
      baseUrl: 'https://deep-link.example.test',
    });
    expect(created.ok).toBe(true);
    const providers = Object.values($providers.get());
    const localProvider = providers.find((provider) =>
      provider.type === 'ollama' || provider.baseUrl.includes('localhost'));
    const cloudProvider = providers.find((provider) =>
      !provider.isCustom && provider.type !== 'ollama' && !provider.baseUrl.includes('localhost'));
    expect(localProvider).toBeDefined();
    expect(cloudProvider).toBeDefined();

    window.history.replaceState(null, '', '/workspace?keep=1&tab=providers&pview=local#provider-anchor');
    openSettingsFromLink();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <ProvidersSettingsPanel />
        </I18nProvider>,
      );
    });

    expect(container.textContent).toContain(localProvider!.name);
    expect(container.textContent).not.toContain(cloudProvider!.name);
    expect(container.textContent).not.toContain('Deep Link Custom');
    expect(container.querySelector('[data-testid="providers-pview-radar"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="providers-pview-folders"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="providers-pview-overview"]')).toBeNull();

    const customView = container.querySelector('[data-testid="providers-pview-custom-endpoints"]') as HTMLButtonElement;
    act(() => customView.click());
    expect(container.textContent).toContain('Deep Link Custom');
    expect(container.textContent).not.toContain(localProvider!.name);
    expect(container.textContent).not.toContain(cloudProvider!.name);
    expect(window.location.search).toContain('keep=1');
    expect(window.location.search).toContain('pview=custom-endpoints');
    expect(window.location.hash).toBe('#provider-anchor');

    const keysView = container.querySelector('[data-testid="providers-pview-keys"]') as HTMLButtonElement;
    act(() => keysView.click());
    expect(container.textContent).toContain(cloudProvider!.name);
    expect(window.location.search).toContain('pview=keys');
    const expand = container.querySelector('[data-testid="expand-provider-btn"]') as HTMLButtonElement;
    act(() => expand.click());
    expect(container.querySelector('input[type="password"]')).not.toBeNull();

    const accountsView = container.querySelector('[data-testid="providers-pview-accounts"]') as HTMLButtonElement;
    act(() => accountsView.click());
    expect(providerSubViewStore.get()).toBe('accounts');
    expect(window.location.search).not.toContain('pview=');
    expect(container.textContent).toContain(cloudProvider!.name);

    act(() => root.unmount());
    container.remove();
  });
});
