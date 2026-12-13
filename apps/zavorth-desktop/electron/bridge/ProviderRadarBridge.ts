import { ipcMain } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  IPC_CHANNELS,
  type ModelFolderRecord,
  type ProviderRadarSnapshot,
  type RadarEndpointDescriptor,
} from '../../src/core/contracts/IpcContracts.js';

export interface ProviderRadarBridgeOptions {
  readonly foldersFile?: string;
  readonly allowPrivateUrls?: () => boolean;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

const DEFAULT_SMART_FOLDERS: readonly ModelFolderRecord[] = [
  {
    id: 'smart-local',
    label: 'Local & Fast',
    icon: '\u26A1',
    smartRule: 'local',
    modelIds: [],
    updatedAt: 0,
  },
  {
    id: 'smart-reasoning',
    label: 'Deep Reasoning',
    icon: '\uD83E\uDDE0',
    smartRule: 'reasoning',
    modelIds: [],
    updatedAt: 0,
  },
];

function isPrivateNetworkHost(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare) return true;
  if (bare === 'localhost' || bare.endsWith('.localhost') || bare.endsWith('.local')) {
    return true;
  }
  const kind = net.isIP(bare);
  if (kind === 4) {
    const [a, b] = bare.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (kind === 6) {
    return bare === '::1' || bare === '::' || bare.startsWith('fe80:') || bare.startsWith('fc') || bare.startsWith('fd');
  }
  return false;
}

export function validateRadarEndpointUrl(rawUrl: string, allowPrivateUrls: boolean): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!allowPrivateUrls && isPrivateNetworkHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createProviderRadarController(options: ProviderRadarBridgeOptions = {}) {
  const baseDir = path.join(os.homedir(), '.zavorth');
  const foldersFile = options.foldersFile ?? path.join(baseDir, 'model-folders.json');
  const fetchImpl = options.fetchFn ?? fetch;
  const now = options.now ?? (() => Date.now());
  const snapshots = new Map<string, ProviderRadarSnapshot>();

  const loadFolders = (): ModelFolderRecord[] => {
    try {
      if (fs.existsSync(foldersFile)) {
        const parsed = JSON.parse(fs.readFileSync(foldersFile, 'utf8')) as unknown;
        if (Array.isArray(parsed)) {
          return parsed as ModelFolderRecord[];
        }
      }
    } catch {
      // Fall back to default folders on malformed storage.
    }
    return [...DEFAULT_SMART_FOLDERS];
  };

  const saveFolders = (folders: readonly ModelFolderRecord[]): void => {
    fs.mkdirSync(path.dirname(foldersFile), { recursive: true });
    const tmpFile = `${foldersFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(folders, null, 2), 'utf8');
    fs.renameSync(tmpFile, foldersFile);
  };

  const probeEndpoint = async (descriptor: RadarEndpointDescriptor): Promise<ProviderRadarSnapshot> => {
    const allowPrivate = options.allowPrivateUrls?.() ?? false;
    const validUrl = validateRadarEndpointUrl(descriptor.modelsUrl, allowPrivate);
    const checkedAt = new Date(now()).toISOString();
    if (!validUrl) {
      const blocked: ProviderRadarSnapshot = {
        provider: descriptor.id,
        label: descriptor.label,
        status: 'offline',
        latencyMs: null,
        modelCount: 0,
        models: [],
        lastCheckedAt: checkedAt,
        error: 'Blocked or invalid endpoint URL',
      };
      snapshots.set(descriptor.id, blocked);
      return blocked;
    }

    const startedAt = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    if (typeof (timer as { unref?: () => void }).unref === 'function') {
      timer.unref();
    }
    try {
      const response = await fetchImpl(validUrl.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      const latencyMs = Math.max(1, now() - startedAt);
      if (!response.ok) {
        const degraded: ProviderRadarSnapshot = {
          provider: descriptor.id,
          label: descriptor.label,
          status: response.status >= 500 ? 'offline' : 'degraded',
          latencyMs,
          modelCount: 0,
          models: [],
          lastCheckedAt: checkedAt,
          error: `HTTP ${response.status}`,
        };
        snapshots.set(descriptor.id, degraded);
        return degraded;
      }
      const payload = (await response.json()) as { data?: Array<{ id?: unknown }>; models?: Array<{ id?: unknown; name?: unknown }> };
      const extracted = [
        ...(Array.isArray(payload.data) ? payload.data.map((m) => String(m.id ?? '').trim()) : []),
        ...(Array.isArray(payload.models) ? payload.models.map((m) => String(m.id ?? m.name ?? '').trim()) : []),
      ].filter(Boolean);
      const uniqueModels = Array.from(new Set(extracted));
      const online: ProviderRadarSnapshot = {
        provider: descriptor.id,
        label: descriptor.label,
        status: 'online',
        latencyMs,
        modelCount: uniqueModels.length,
        models: uniqueModels,
        lastCheckedAt: checkedAt,
      };
      snapshots.set(descriptor.id, online);
      return online;
    } catch (error) {
      const offline: ProviderRadarSnapshot = {
        provider: descriptor.id,
        label: descriptor.label,
        status: 'offline',
        latencyMs: null,
        modelCount: 0,
        models: [],
        lastCheckedAt: checkedAt,
        error: error instanceof Error ? error.message : 'Probe failed',
      };
      snapshots.set(descriptor.id, offline);
      return offline;
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    getSnapshots: (): ProviderRadarSnapshot[] => Array.from(snapshots.values()),
    probeProvider: probeEndpoint,
    probeAll: async (descriptors: readonly RadarEndpointDescriptor[]): Promise<ProviderRadarSnapshot[]> =>
      Promise.all(descriptors.map((descriptor) => probeEndpoint(descriptor))),
    listFolders: loadFolders,
    saveFolder: (input: Partial<ModelFolderRecord> & { label: string }): ModelFolderRecord[] => {
      const current = loadFolders();
      const folderId = input.id?.trim() || `folder-${crypto.randomUUID().slice(0, 8)}`;
      const nextRecord: ModelFolderRecord = {
        id: folderId,
        label: input.label.trim() || 'Untitled Folder',
        icon: input.icon?.trim() || '\uD83D\uDCC1',
        smartRule: input.smartRule ?? null,
        modelIds: Array.isArray(input.modelIds) ? Array.from(new Set(input.modelIds.map(String))) : [],
        updatedAt: now(),
      };
      const idx = current.findIndex((item) => item.id === folderId);
      const next = idx >= 0
        ? current.map((item, i) => (i === idx ? nextRecord : item))
        : [...current, nextRecord];
      saveFolders(next);
      return next;
    },
    deleteFolder: (folderId: string): ModelFolderRecord[] => {
      const next = loadFolders().filter((folder) => folder.id !== folderId);
      saveFolders(next);
      return next;
    },
    assignModels: (folderId: string, modelIds: readonly string[]): ModelFolderRecord[] => {
      const cleanIds = Array.from(new Set(modelIds.map((id) => id.trim()).filter(Boolean)));
      const next = loadFolders().map((folder) =>
        folder.id === folderId ? { ...folder, modelIds: cleanIds, updatedAt: now() } : folder,
      );
      saveFolders(next);
      return next;
    },
  };
}

export function registerProviderRadarHandlers(options: ProviderRadarBridgeOptions = {}): () => void {
  const controller = createProviderRadarController(options);
  ipcMain.handle(IPC_CHANNELS.RADAR_GET_SNAPSHOTS, () => controller.getSnapshots());
  ipcMain.handle(IPC_CHANNELS.RADAR_PROBE_PROVIDER, (_event, descriptor: RadarEndpointDescriptor) =>
    controller.probeProvider(descriptor),
  );
  ipcMain.handle(IPC_CHANNELS.RADAR_PROBE_ALL, (_event, descriptors: readonly RadarEndpointDescriptor[]) =>
    controller.probeAll(Array.isArray(descriptors) ? descriptors : []),
  );
  ipcMain.handle(IPC_CHANNELS.MODEL_FOLDERS_LIST, () => controller.listFolders());
  ipcMain.handle(
    IPC_CHANNELS.MODEL_FOLDERS_SAVE,
    (_event, folder: Partial<ModelFolderRecord> & { label: string }) => controller.saveFolder(folder),
  );
  ipcMain.handle(IPC_CHANNELS.MODEL_FOLDERS_DELETE, (_event, folderId: string) =>
    controller.deleteFolder(folderId),
  );
  ipcMain.handle(
    IPC_CHANNELS.MODEL_FOLDERS_ASSIGN,
    (_event, payload: { folderId: string; modelIds: readonly string[] }) =>
      controller.assignModels(payload.folderId, payload.modelIds),
  );

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.RADAR_GET_SNAPSHOTS);
    ipcMain.removeHandler(IPC_CHANNELS.RADAR_PROBE_PROVIDER);
    ipcMain.removeHandler(IPC_CHANNELS.RADAR_PROBE_ALL);
    ipcMain.removeHandler(IPC_CHANNELS.MODEL_FOLDERS_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.MODEL_FOLDERS_SAVE);
    ipcMain.removeHandler(IPC_CHANNELS.MODEL_FOLDERS_DELETE);
    ipcMain.removeHandler(IPC_CHANNELS.MODEL_FOLDERS_ASSIGN);
  };
}
