import { atom } from 'nanostores';
import type { QuickEntryHostStatus } from '../../../electron/bridge/IpcContracts.js';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface QuickEntryState {
  enabled: boolean;
  registered: boolean | null;
  error: null | QuickEntryRegistrationError;
  shortcut: string;
}

export type QuickEntryRegistrationError = 'invalid' | 'taken';

export interface QuickEntryStatus {
  enabled: boolean;
  error: null | QuickEntryRegistrationError;
  registered: boolean;
  shortcut: string;
}

export const QUICK_ENTRY_DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';

export const $quickEntry = atom<QuickEntryState>({
  enabled: true,
  error: null,
  registered: null,
  shortcut: QUICK_ENTRY_DEFAULT_SHORTCUT,
});

function applyStatus(status: QuickEntryStatus | QuickEntryHostStatus | undefined): void {
  if (!status) return;

  const derivedError: null | QuickEntryRegistrationError =
    'error' in status && status.error
      ? status.error
      : 'errorCode' in status && status.errorCode === 'quick_entry.registration_failed'
        ? 'taken'
        : null;

  $quickEntry.set({
    enabled: status.enabled === true,
    error: derivedError,
    registered: status.registered === true,
    shortcut:
      typeof status.shortcut === 'string' && status.shortcut
        ? status.shortcut
        : QUICK_ENTRY_DEFAULT_SHORTCUT,
  });
}

export function canUseQuickEntry(): boolean {
  return typeof getSurfaceDesktopApi()?.quickEntry?.getSettings === 'function';
}

export async function loadQuickEntrySettings(): Promise<void> {
  if (!canUseQuickEntry()) return;

  try {
    applyStatus(await getSurfaceDesktopApi()?.quickEntry?.getSettings?.());
  } catch (error) { rendererLogger.debug('Keep last known store snapshot when IPC read fails.', error); }
}

export async function saveQuickEntrySettings(patch: {
  enabled?: boolean;
  shortcut?: string;
}): Promise<void> {
  if (!canUseQuickEntry()) return;

  const previous = $quickEntry.get();
  $quickEntry.set({ ...previous, ...patch, registered: previous.registered });

  try {
    applyStatus(await getSurfaceDesktopApi()?.quickEntry?.setSettings?.(patch));
  } catch {
    $quickEntry.set(previous);
  }
}

export interface QuickEntrySessionOption {
  id: string;
  title: string;
}

export const QUICK_TARGET_CURRENT = 'current';
export const QUICK_TARGET_NEW = 'new';

export interface QuickEntryStatePush {
  connected: boolean;
  sessions: QuickEntrySessionOption[];
}

export interface QuickEntrySubmitPayload {
  target: string;
  text: string;
}

export interface QuickComposerState {
  connected: boolean;
  draft: string;
  sessions: QuickEntrySessionOption[];
  submitting: boolean;
  target: string;
  visible: boolean;
}

export type QuickComposerEvent =
  | { type: 'blur' }
  | { type: 'dismiss' }
  | { type: 'edit'; draft: string }
  | { type: 'shown' }
  | { type: 'state'; connected: boolean; sessions: QuickEntrySessionOption[] }
  | { type: 'submit' }
  | { type: 'target'; target: string };

export interface QuickComposerTransition {
  send: null | QuickEntrySubmitPayload;
  state: QuickComposerState;
}

export const initialQuickComposerState: QuickComposerState = {
  connected: false,
  draft: '',
  sessions: [],
  submitting: false,
  target: QUICK_TARGET_CURRENT,
  visible: true,
};

export function quickComposerReducer(
  state: QuickComposerState,
  event: QuickComposerEvent,
): QuickComposerTransition {
  switch (event.type) {
    case 'blur':
    case 'dismiss': {
      return {
        send: null,
        state: {
          ...state,
          draft: '',
          submitting: false,
          target: QUICK_TARGET_CURRENT,
          visible: false,
        },
      };
    }

    case 'edit': {
      return { send: null, state: { ...state, draft: event.draft } };
    }

    case 'shown': {
      return {
        send: null,
        state: {
          ...state,
          draft: '',
          submitting: false,
          target: QUICK_TARGET_CURRENT,
          visible: true,
        },
      };
    }

    case 'state': {
      const targetStillValid =
        event.connected &&
        (state.target === QUICK_TARGET_CURRENT ||
          state.target === QUICK_TARGET_NEW ||
          event.sessions.some((session) => session.id === state.target));

      return {
        send: null,
        state: {
          ...state,
          connected: event.connected,
          sessions: event.sessions,
          target: targetStillValid ? state.target : QUICK_TARGET_CURRENT,
        },
      };
    }

    case 'submit': {
      const text = state.draft.trim();
      if (!text || state.submitting || !state.connected) {
        return { send: null, state };
      }

      return {
        send: { target: state.target, text },
        state: { ...state, draft: '', submitting: true, visible: false },
      };
    }

    case 'target': {
      return { send: null, state: { ...state, target: event.target } };
    }

    default: {
      return { send: null, state };
    }
  }
}

let submitHandler: ((payload: QuickEntrySubmitPayload) => void) | null = null;
let unsubscribeSubmit: (() => void) | null = null;

export function setLegacyQuickEntrySubmitHandler(
  fn: ((payload: QuickEntrySubmitPayload) => void) | null,
): void {
  submitHandler = fn;
}

function normalizeSubmitPayload(raw: unknown): null | QuickEntrySubmitPayload {
  if (typeof raw === 'string') {
    return raw.trim() ? { target: QUICK_TARGET_CURRENT, text: raw } : null;
  }

  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const text = typeof record.text === 'string' ? record.text : '';
  if (!text.trim()) {
    return null;
  }

  return {
    target:
      typeof record.target === 'string' && record.target
        ? record.target
        : QUICK_TARGET_CURRENT,
    text,
  };
}

export function initLegacyQuickEntryBridge(): () => void {
  const api = getSurfaceDesktopApi()?.quickEntry;
  if (!api?.onSubmit || unsubscribeSubmit) {
    return () => {};
  }

  unsubscribeSubmit = api.onSubmit((raw: unknown) => {
    const payload = normalizeSubmitPayload(raw);
    if (payload) {
      submitHandler?.(payload);
    }
  });

  return () => {
    unsubscribeSubmit?.();
    unsubscribeSubmit = null;
  };
}
