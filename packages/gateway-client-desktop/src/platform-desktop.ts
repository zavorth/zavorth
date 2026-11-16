// Platform Bridge — Desktop (Electron) Implementation
// Provides native capabilities for the desktop app.

import type {
  PlatformBridge,
  PlatformInfo,
  PlatformCapability,
  SaveDialogOptions,
  OpenDialogOptions,
  NotificationOptions,
} from '@zavorth/gateway-client-core/transport.js';

// ============================================================================
// Desktop API Interface (matches preload.ts)
// ============================================================================

interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
}

// ============================================================================
// Desktop Platform Bridge
// ============================================================================

export class DesktopPlatformBridge implements PlatformBridge {
  readonly #capabilities: Set<PlatformCapability> = new Set([
    'filesystem',
    'notifications',
    'shell',
    'tray',
    'window-management',
    'clipboard',
    'native-dialogs',
    'auto-updater',
    'hardware-acceleration',
  ]);

  #getApi(): DesktopApi | null {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { zavorthDesktop?: DesktopApi }).zavorthDesktop ?? null;
  }

  async readFile(path: string): Promise<Uint8Array> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    const result = await api.ipcInvoke('fs:readFile', { path });
    return new Uint8Array(result as number[]);
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    await api.ipcInvoke('fs:writeFile', { path, data: Array.from(data) });
  }

  async notify(title: string, body: string, options?: NotificationOptions): Promise<void> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    await api.ipcInvoke('notifications:show', { title, body, ...options });
  }

  async openExternal(url: string): Promise<void> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    await api.ipcInvoke('shell:openExternal', { url });
  }

  async showSaveDialog(options: SaveDialogOptions): Promise<string | null> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    const result = await api.ipcInvoke('dialog:showSaveDialog', options);
    const r = result as { canceled: boolean; filePath?: string };
    return r.canceled ? null : r.filePath ?? null;
  }

  async showOpenDialog(options: OpenDialogOptions): Promise<string[] | null> {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    const result = await api.ipcInvoke('dialog:showOpenDialog', options);
    const r = result as { canceled: boolean; filePaths: string[] };
    return r.canceled ? null : r.filePaths;
  }

  getPlatform(): PlatformInfo {
    const api = this.#getApi();
    if (!api) throw new Error('Desktop API not available');
    return {
      platform: api.platform as 'win32' | 'darwin' | 'linux',
      isDesktop: true,
      isWeb: false,
      version: api.version,
    };
  }

  hasCapability(cap: PlatformCapability): boolean {
    return this.#capabilities.has(cap);
  }
}