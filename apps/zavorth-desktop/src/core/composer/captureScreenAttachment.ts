import type { ChatAttachment } from '@zavorth/ui';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import {
  IPC_CHANNELS,
  type ScreenCaptureResult,
} from '../contracts/IpcContracts.js';

/**
 * One OS screen capture for the composer, using the host's existing
 * `SYSTEM_CAPTURE_SCREEN` capability. Electron owns the permission gate and
 * the capture itself; the renderer only turns a successful PNG into an
 * ordinary image attachment so the normal send/upload path applies.
 */

export type ScreenCaptureErrorKey =
  | 'capture.disabled'
  | 'capture.no_source'
  | 'capture.no_handler';

export type ScreenCaptureOutcome =
  | { readonly ok: true; readonly attachment: ChatAttachment }
  | { readonly ok: false; readonly errorKey: ScreenCaptureErrorKey };

function errorKeyFor(code: string | undefined): ScreenCaptureErrorKey {
  if (code === 'capture.disabled') return 'capture.disabled';
  if (code === 'capture.no_source') return 'capture.no_source';
  return 'capture.no_handler';
}

/** Maps a host capture result without touching any shared state. */
export function screenCaptureOutcome(
  result: ScreenCaptureResult | null | undefined,
  now: number = Date.now(),
): ScreenCaptureOutcome {
  if (!result?.ok || !result.thumbnailDataUrl) {
    return { ok: false, errorKey: errorKeyFor(result?.errorCode) };
  }
  const stamp = new Date(now);
  const fileStamp = stamp.toISOString().replace(/[:.]/gu, '-');
  return {
    ok: true,
    attachment: {
      id: `screenshot-${now}`,
      kind: 'image',
      name: `Screenshot ${fileStamp}.png`,
      mimeType: 'image/png',
      dataUrl: result.thumbnailDataUrl,
      url: result.thumbnailDataUrl,
      sizeBytes: result.byteSize ?? 0,
      origin: 'paste',
    },
  };
}

/** Captures the primary display through the host and returns a composer attachment. */
export async function captureScreenAttachment(
  now: number = Date.now(),
): Promise<ScreenCaptureOutcome> {
  if (!desktopBridge.isElectron) {
    return { ok: false, errorKey: 'capture.no_handler' };
  }
  try {
    const result = await desktopBridge.sendIpc<ScreenCaptureResult>(
      IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN,
    );
    return screenCaptureOutcome(result, now);
  } catch {
    return { ok: false, errorKey: 'capture.no_handler' };
  }
}
