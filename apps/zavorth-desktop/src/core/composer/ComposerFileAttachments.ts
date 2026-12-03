import { desktopBridge } from '../bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  type NativePickedFile,
  type OpenFilesResult,
} from '../../../electron/bridge/IpcContracts.js';

export interface ComposerFileAttachmentConsumer {
  readonly sessionId?: string | undefined;
  readonly attach: (files: readonly NativePickedFile[]) => boolean;
}

export type ComposerFileSelectionResult =
  | { readonly status: 'attached'; readonly files: readonly NativePickedFile[] }
  | { readonly status: 'canceled' }
  | { readonly status: 'failed'; readonly error: string };

let activeConsumer: ComposerFileAttachmentConsumer | null = null;

export function registerComposerFileAttachmentConsumer(
  consumer: ComposerFileAttachmentConsumer,
): () => void {
  activeConsumer = consumer;
  return () => {
    if (activeConsumer === consumer) activeConsumer = null;
  };
}

function isPickedFile(value: unknown): value is NativePickedFile {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<NativePickedFile>;
  return typeof candidate.path === 'string' && candidate.path.trim().length > 0
    && typeof candidate.name === 'string' && candidate.name.trim().length > 0;
}

function parsePickerResult(value: unknown): OpenFilesResult | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<OpenFilesResult>;
  if (candidate.status === 'canceled') return { status: 'canceled' };
  if (candidate.status === 'error') return { status: 'error', error: 'file_dialog_failed' };
  if (candidate.status !== 'selected' || !Array.isArray(candidate.files)) return null;
  if (candidate.files.length === 0 || !candidate.files.every(isPickedFile)) return null;
  return { status: 'selected', files: candidate.files };
}

/** Selects native files and stages them only in the composer that requested the operation. */
export async function selectFilesForComposer(
  sessionId?: string,
): Promise<ComposerFileSelectionResult> {
  const initialConsumer = activeConsumer;
  if (!desktopBridge.isElectron) {
    return { status: 'failed', error: 'composer.native_host_unavailable' };
  }
  if (!initialConsumer) {
    return { status: 'failed', error: 'composer.consumer_unavailable' };
  }
  const requestedSessionId = sessionId?.trim() || undefined;
  const consumerSessionId = initialConsumer.sessionId?.trim() || undefined;
  if (requestedSessionId !== consumerSessionId) {
    return { status: 'failed', error: 'composer.session_mismatch' };
  }

  let rawResult: unknown;
  try {
    rawResult = await desktopBridge.sendIpc<OpenFilesResult>(IPC_CHANNELS.FILES_OPEN_DIALOG);
  } catch {
    return { status: 'failed', error: 'composer.file_picker_failed' };
  }
  const result = parsePickerResult(rawResult);
  if (!result) return { status: 'failed', error: 'composer.file_picker_failed' };
  if (result.status === 'canceled') return { status: 'canceled' };
  if (result.status === 'error') return { status: 'failed', error: 'composer.file_picker_failed' };
  if (activeConsumer !== initialConsumer) {
    return { status: 'failed', error: 'composer.session_changed' };
  }
  return initialConsumer.attach(result.files)
    ? { status: 'attached', files: result.files }
    : { status: 'failed', error: 'composer.attachment_rejected' };
}
