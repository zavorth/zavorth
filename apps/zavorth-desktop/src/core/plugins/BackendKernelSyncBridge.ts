import { atom } from 'nanostores';

export interface BackendKernelPluginEntrySnapshot {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly state: 'active' | 'parked' | 'disabled' | 'failed';
  readonly providedServices: readonly string[];
  readonly lastError?: string | null;
}

export interface BackendKernelSnapshot {
  readonly totalPlugins: number;
  readonly activeCount: number;
  readonly plugins: readonly BackendKernelPluginEntrySnapshot[];
}

export interface BackendKernelTransport {
  readonly getSnapshot: () => Promise<BackendKernelSnapshot | null>;
  readonly togglePlugin: (
    pluginId: string,
    enabled: boolean,
  ) => Promise<BackendKernelSnapshot | null>;
  readonly reloadPlugin: (pluginId: string) => Promise<BackendKernelSnapshot | null>;
}

export const $backendKernelSnapshot = atom<BackendKernelSnapshot | null>(null);

let activeTransport: BackendKernelTransport | null = null;

export function registerBackendKernelTransport(transport: BackendKernelTransport | null): void {
  activeTransport = transport;
}

export async function refreshBackendKernelSnapshot(): Promise<BackendKernelSnapshot | null> {
  if (!activeTransport) {
    return $backendKernelSnapshot.get();
  }
  try {
    const snapshot = await activeTransport.getSnapshot();
    $backendKernelSnapshot.set(snapshot);
    return snapshot;
  } catch {
    return $backendKernelSnapshot.get();
  }
}

export async function toggleBackendKernelPluginFromUi(
  pluginId: string,
  enabled: boolean,
): Promise<BackendKernelSnapshot | null> {
  if (!activeTransport) return $backendKernelSnapshot.get();
  try {
    const snapshot = await activeTransport.togglePlugin(pluginId, enabled);
    if (snapshot) {
      $backendKernelSnapshot.set(snapshot);
    }
    return snapshot;
  } catch {
    return $backendKernelSnapshot.get();
  }
}

export async function reloadBackendKernelPluginFromUi(
  pluginId: string,
): Promise<BackendKernelSnapshot | null> {
  if (!activeTransport) return $backendKernelSnapshot.get();
  try {
    const snapshot = await activeTransport.reloadPlugin(pluginId);
    if (snapshot) {
      $backendKernelSnapshot.set(snapshot);
    }
    return snapshot;
  } catch {
    return $backendKernelSnapshot.get();
  }
}

export function resetBackendKernelBridgeForTests(): void {
  activeTransport = null;
  $backendKernelSnapshot.set(null);
}
