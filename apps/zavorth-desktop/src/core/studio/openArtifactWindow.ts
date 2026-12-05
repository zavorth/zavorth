import { SURFACE_IPC_CHANNELS } from '../../../electron/bridge/IpcContracts';
import { desktopBridge } from '../bridge/DesktopBridge';

export interface ArtifactWindowPayload {
  readonly title: string;
  readonly html?: string;
  readonly code?: string;
  readonly filePath?: string;
}

const ARTIFACT_STORAGE_PREFIX = 'zavorth:artifact-window:v1:';

export function readStoredArtifactWindowPayload(surfaceId: string): ArtifactWindowPayload | null {
  if (typeof window === 'undefined' || !surfaceId) return null;
  try {
    const raw = window.localStorage.getItem(`${ARTIFACT_STORAGE_PREFIX}${surfaceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ArtifactWindowPayload>;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return {
      title: parsed.title,
      ...(typeof parsed.html === 'string' ? { html: parsed.html } : {}),
      ...(typeof parsed.code === 'string' ? { code: parsed.code } : {}),
      ...(typeof parsed.filePath === 'string' ? { filePath: parsed.filePath } : {}),
    };
  } catch {
    return null;
  }
}

function persistArtifactWindowPayload(surfaceId: string, payload: ArtifactWindowPayload): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${ARTIFACT_STORAGE_PREFIX}${surfaceId}`, JSON.stringify(payload));
  } catch (err) {
    console.warn('[openArtifactInWindow] Failed to persist window payload:', err);
  }
}

export async function openArtifactInWindow(payload: ArtifactWindowPayload): Promise<boolean> {
  const safeId = `artifact-app-${Date.now()}`;
  persistArtifactWindowPayload(safeId, payload);

  if (desktopBridge.isElectron) {
    try {
      await desktopBridge.ipcInvoke(SURFACE_IPC_CHANNELS.OPEN, {
        id: safeId,
        type: 'artifact-app',
        width: 980,
        height: 680,
        framed: true,
        resizable: true,
        skipTaskbar: false,
        alwaysOnTop: false,
        transparent: false,
        focusable: true,
        payload: {
          title: payload.title,
          ...(payload.html ? { html: payload.html } : {}),
          ...(payload.code ? { code: payload.code } : {}),
          ...(payload.filePath ? { filePath: payload.filePath } : {}),
        },
      });
      return true;
    } catch (err) {
      console.error('[openArtifactInWindow] Electron window open failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.search = `?surface=artifact-app&surfaceId=${encodeURIComponent(safeId)}`;
    const popup = window.open(url.toString(), safeId, 'popup=yes,width=980,height=680');
    return Boolean(popup);
  }

  return false;
}
