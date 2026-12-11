import { desktopBridge } from '../bridge/DesktopBridge';
import { SECRET_IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface VaultCapability {
  readonly available: boolean;
  readonly backend: 'electron-safe-storage' | 'unavailable';
}

export interface VaultOperationResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly value?: string | null;
  readonly keys?: readonly string[];
}

export async function getVaultCapability(): Promise<VaultCapability> {
  if (!desktopBridge.isElectron) {
    return { available: false, backend: 'unavailable' };
  }
  try {
    const res = await desktopBridge.sendIpc<VaultCapability>(SECRET_IPC_CHANNELS.CAPABILITY);
    if (res && typeof res.available === 'boolean') {
      return res;
    }
  } catch (error) { rendererLogger.debug('Fall through to unavailable', error); }
  return { available: false, backend: 'unavailable' };
}

const VAULT_IPC_ERROR = 'Credential vault request failed';

async function invokeVault<T extends VaultOperationResult>(channel: string, payload?: unknown): Promise<T> {
  try {
    const result = await desktopBridge.sendIpc<T>(channel, payload);
    return result ?? ({ ok: false, error: 'No response from credential vault' } as T);
  } catch {
    return { ok: false, error: VAULT_IPC_ERROR } as T;
  }
}

export async function listVaultSecretKeys(): Promise<{ ok: boolean; keys: readonly string[]; encrypted: boolean; error?: string }> {
  if (!desktopBridge.isElectron) {
    return { ok: false, keys: [], encrypted: false, error: 'OS credential encryption requires Electron host' };
  }
  const res = await invokeVault<VaultOperationResult & { encrypted?: boolean }>(SECRET_IPC_CHANNELS.LIST);
  return {
    ok: Boolean(res.ok),
    keys: res.keys ?? [],
    encrypted: Boolean(res.encrypted),
    error: res.error,
  };
}

export async function setVaultSecret(key: string, value: string): Promise<VaultOperationResult> {
  if (!desktopBridge.isElectron) {
    return { ok: false, error: 'OS credential encryption (safeStorage) requires Electron host' };
  }
  return invokeVault(SECRET_IPC_CHANNELS.SET, { key, value });
}

export async function getVaultSecret(key: string): Promise<VaultOperationResult> {
  if (!desktopBridge.isElectron) {
    return { ok: false, error: 'OS credential encryption (safeStorage) requires Electron host' };
  }
  return invokeVault(SECRET_IPC_CHANNELS.GET, { key });
}

export async function deleteVaultSecret(key: string): Promise<VaultOperationResult> {
  if (!desktopBridge.isElectron) {
    return { ok: false, error: 'OS credential encryption (safeStorage) requires Electron host' };
  }
  return invokeVault(SECRET_IPC_CHANNELS.DELETE, { key });
}
