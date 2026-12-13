import { dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import path from 'node:path';
import {
  IPC_CHANNELS,
  type OpenExternalRequest,
  type OpenExternalResult,
  type OpenFilesRequest,
  type OpenFilesResult,
} from '../../src/core/contracts/IpcContracts.js';
import { resolvePickerDefaultPath } from '../services/WslPathBridgeService.js';

/**
 * Dialog paths keep the separator of the host that produced them, so a
 * Windows path can reach a POSIX runner in tests and vice versa.
 */
function basenameOf(filePath: string): string {
  const isWindowsPath = /^[A-Za-z]:[\\/]/.test(filePath) || filePath.startsWith('\\\\');
  return isWindowsPath ? path.win32.basename(filePath) : path.posix.basename(filePath);
}

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return false;
  if (lower === 'localhost' || lower === '::1' || lower.endsWith('.local') || lower.endsWith('.localhost')) {
    return true;
  }
  const parts = lower.split('.').map((p) => Number(p));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function validatedExternalUrl(value: string, allowPrivateUrls = true): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (!allowPrivateUrls && isPrivateHostname(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function openExternal(value: unknown, allowPrivateUrls = true): Promise<OpenExternalResult> {
  const url = typeof value === 'string' ? validatedExternalUrl(value.trim(), allowPrivateUrls) : null;
  if (!url) return { ok: false, error: 'invalid_url' };
  try {
    await shell.openExternal(url);
    return { ok: true };
  } catch {
    return { ok: false, error: 'open_failed' };
  }
}

/** Denies renderer-created windows and routes only validated web URLs to the OS. */
export function handleExternalWindowOpen(
  details: { readonly url: string },
  allowPrivateUrls = true,
): { readonly action: 'deny' } {
  void openExternal(details.url, allowPrivateUrls);
  return { action: 'deny' };
}

export interface SystemFileBridgeOptions {
  readonly isPrivateUrlsAllowed?: () => boolean;
}

/** Registers the narrow native file-selection and external-link capabilities. */
export function registerSystemFileBridge(
  mainWindow: BrowserWindow,
  options?: SystemFileBridgeOptions,
): () => void {
  const handleOpenFiles = async (
    _event: Electron.IpcMainInvokeEvent,
    request?: OpenFilesRequest,
  ): Promise<OpenFilesResult> => {
    try {
      const title = request?.title?.trim();
      const defaultPath = resolvePickerDefaultPath(request?.defaultPath);
      const result = await dialog.showOpenDialog(mainWindow, {
        ...(title ? { title } : {}),
        ...(defaultPath ? { defaultPath } : {}),
        properties: ['openFile', 'multiSelections'],
      });
      if (result.canceled || result.filePaths.length === 0) return { status: 'canceled' };
      return {
        status: 'selected',
        files: result.filePaths.map((filePath) => ({
          path: filePath,
          name: basenameOf(filePath),
        })),
      };
    } catch {
      return { status: 'error', error: 'file_dialog_failed' };
    }
  };

  const handleOpenExternal = async (
    _event: Electron.IpcMainInvokeEvent,
    request: OpenExternalRequest,
  ): Promise<OpenExternalResult> =>
    openExternal(
      request?.url,
      options?.isPrivateUrlsAllowed ? options.isPrivateUrlsAllowed() : true,
    );

  ipcMain.handle(IPC_CHANNELS.FILES_OPEN_DIALOG, handleOpenFiles);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, handleOpenExternal);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.FILES_OPEN_DIALOG);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL);
  };
}
