// Platform Bridge — Web Implementation
// Provides web-compatible capabilities (subset of desktop).

import type {
  PlatformBridge,
  PlatformInfo,
  PlatformCapability,
  SaveDialogOptions,
  OpenDialogOptions,
  NotificationOptions,
} from '@zavorth/gateway-client-core/transport.js';

// ============================================================================
// Web Platform Bridge
// ============================================================================

export class WebPlatformBridge implements PlatformBridge {
  readonly #capabilities: Set<PlatformCapability> = new Set([
    'notifications',
    'clipboard',
    // Web cannot do: filesystem, shell, tray, window-management, native-dialogs, auto-updater, hardware-acceleration
  ]);

  #notificationPermission: NotificationPermission = 'default';

  constructor() {
    if (typeof Notification !== 'undefined') {
      this.#notificationPermission = Notification.permission;
    }
  }

  async readFile(_path: string): Promise<Uint8Array> {
    throw new Error('Filesystem access not available in web context. Use file input element instead.');
  }

  async writeFile(_path: string, _data: Uint8Array): Promise<void> {
    throw new Error('Filesystem write not available in web context. Use download attribute or File System Access API.');
  }

  async notify(title: string, body: string, options?: NotificationOptions): Promise<void> {
    if (this.#notificationPermission === 'denied') {
      console.warn('[WebPlatformBridge] Notification permission denied');
      return;
    }

    if (this.#notificationPermission === 'default') {
      this.#notificationPermission = await Notification.requestPermission();
      if (this.#notificationPermission === 'denied') {
        return;
      }
    }

    const notification = new Notification(title, {
      body,
      icon: options?.icon,
      silent: options?.silent,
    });

    if (options?.onClick) {
      notification.onclick = () => {
        options.onClick?.();
        notification.close();
      };
    }

    // Auto-close after 5 seconds
    setTimeout(() => notification.close(), 5000);
  }

  async openExternal(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async showSaveDialog(options: SaveDialogOptions): Promise<string | null> {
    // Use the File System Access API if available, otherwise fallback to download
    try {
      if ('showSaveFilePicker' in window) {
        const handle = await (window as unknown as { showSaveFilePicker: (options: SaveDialogOptions) => Promise<FileSystemFileHandle> }).showSaveFilePicker({
          suggestedName: options.defaultPath?.split('/').pop() || 'file',
          types: options.filters?.map((f: { name: string; extensions: readonly string[] }) => ({
            description: f.name,
            accept: { [f.extensions.map((e: string) => `.${e}`).join(',')]: [...f.extensions] },
          })),
        });
        return handle.name;
      }
    } catch {
      // User cancelled or API not available
    }

    // Fallback: create a download link
    console.warn('[WebPlatformBridge] showSaveFilePicker not available, using download fallback');
    return null;
  }

  async showOpenDialog(options: OpenDialogOptions): Promise<string[] | null> {
    try {
      if ('showOpenFilePicker' in window) {
        const handles = await (window as unknown as { showOpenFilePicker: (options: OpenDialogOptions) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker({
          multiple: options.properties?.includes('multiSelections'),
          types: options.filters?.map((f: { name: string; extensions: readonly string[] }) => ({
            description: f.name,
            accept: { [f.extensions.map((e: string) => `.${e}`).join(',')]: [...f.extensions] },
          })),
        });
        return handles.map(h => h.name);
      }
    } catch {
      // User cancelled or API not available
    }

    console.warn('[WebPlatformBridge] showOpenFilePicker not available');
    return null;
  }

  getPlatform(): PlatformInfo {
    return {
      platform: 'web',
      isDesktop: false,
      isWeb: true,
      version: navigator.userAgent,
    };
  }

  hasCapability(cap: PlatformCapability): boolean {
    return this.#capabilities.has(cap);
  }
}

// ============================================================================
// File System Access API Types (for TypeScript)
// ============================================================================

interface FileSystemFileHandle {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FileSystemWritableFileStream>;
}

interface FileSystemWritableFileStream extends WritableStream {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
}