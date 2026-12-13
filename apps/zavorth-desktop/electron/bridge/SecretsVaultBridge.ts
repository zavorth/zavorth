import { ipcMain, safeStorage, type IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SECRET_IPC_CHANNELS } from '../../src/core/contracts/IpcContracts.js';

const VAULT_FILE = path.join(os.homedir(), '.zavorth', 'desktop-secrets.vault.json');

interface VaultDiskFormat {
  readonly encrypted: Record<string, string>;
}

function readVaultFile(): VaultDiskFormat {
  try {
    const raw = fs.readFileSync(VAULT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<VaultDiskFormat>;
    if (parsed && typeof parsed.encrypted === 'object' && parsed.encrypted !== null) {
      return { encrypted: parsed.encrypted };
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
  return { encrypted: {} };
}

function writeVaultFile(data: VaultDiskFormat): void {
  fs.mkdirSync(path.dirname(VAULT_FILE), { recursive: true });
  fs.writeFileSync(VAULT_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export function registerSecretsVaultHandlers(): () => void {
  ipcMain.handle(SECRET_IPC_CHANNELS.CAPABILITY, () => ({
    available: safeStorage.isEncryptionAvailable(),
    backend: safeStorage.isEncryptionAvailable() ? 'electron-safe-storage' : 'unavailable',
  }));

  ipcMain.handle(
    SECRET_IPC_CHANNELS.SET,
    (_event: IpcMainInvokeEvent, payload: { key: string; value: string }) => {
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: 'OS credential encryption (safeStorage) is unavailable' };
      }
      if (!payload || typeof payload.key !== 'string' || !payload.key.trim()) {
        return { ok: false, error: 'Invalid secret key' };
      }
      const vault = readVaultFile();
      const encryptedBuf = safeStorage.encryptString(payload.value);
      vault.encrypted[payload.key] = encryptedBuf.toString('base64');
      writeVaultFile(vault);
      return { ok: true, key: payload.key };
    },
  );

  ipcMain.handle(
    SECRET_IPC_CHANNELS.GET,
    (_event: IpcMainInvokeEvent, payload: { key: string }) => {
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: 'OS credential encryption (safeStorage) is unavailable' };
      }
      const vault = readVaultFile();
      const encoded = vault.encrypted[payload.key];
      if (!encoded) {
        return { ok: true, value: null };
      }
      const decrypted = safeStorage.decryptString(Buffer.from(encoded, 'base64'));
      return { ok: true, value: decrypted };
    },
  );

  ipcMain.handle(
    SECRET_IPC_CHANNELS.DELETE,
    (_event: IpcMainInvokeEvent, payload: { key: string }) => {
      const vault = readVaultFile();
      delete vault.encrypted[payload.key];
      writeVaultFile(vault);
      return { ok: true, key: payload.key };
    },
  );

  ipcMain.handle(SECRET_IPC_CHANNELS.LIST, () => {
    const vault = readVaultFile();
    return {
      ok: true,
      keys: Object.keys(vault.encrypted),
      encrypted: safeStorage.isEncryptionAvailable(),
    };
  });

  return () => {
    ipcMain.removeHandler(SECRET_IPC_CHANNELS.CAPABILITY);
    ipcMain.removeHandler(SECRET_IPC_CHANNELS.SET);
    ipcMain.removeHandler(SECRET_IPC_CHANNELS.GET);
    ipcMain.removeHandler(SECRET_IPC_CHANNELS.DELETE);
    ipcMain.removeHandler(SECRET_IPC_CHANNELS.LIST);
  };
}
