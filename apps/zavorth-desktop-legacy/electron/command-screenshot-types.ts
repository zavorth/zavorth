export type ScreenshotState =
  | 'disabled'
  | 'starting'
  | 'ready'
  | 'input-permission'
  | 'screen-permission'
  | 'unavailable';

export interface ScreenshotStatus {
  enabled: boolean;
  state: ScreenshotState;
  permissionGranted?: boolean;
  canPrompt?: boolean;
}

export type ScreenshotCaptureResult =
  | { ok: true; png: Uint8Array }
  | { ok: false; error: string };

export interface ScreenshotRequest {
  id: string;
  source?: string;
  timestamp?: string;
}

export interface ScreenshotSettings {
  enabled: boolean;
  autoAttach?: boolean;
  quality?: number;
}

export interface ScreenshotApi {
  getSettings: () => Promise<ScreenshotStatus>;
  setEnabled: (enabled: boolean) => Promise<ScreenshotStatus>;
  openPermissionSettings: (target?: 'input' | 'screen') => Promise<void>;
  onStatus: (callback: (status: ScreenshotStatus) => void) => () => void;
  capture: (requestId?: string) => Promise<ScreenshotCaptureResult>;
  onRequest: (callback: (id: string) => void) => () => void;
}
