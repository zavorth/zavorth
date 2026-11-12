/// <reference types="vite/client" />

/**
 * The desktop API, as the renderer sees it.
 *
 * The renderer never talks to Electron directly: it reaches the machine
 * through the capabilities the preload exposes. The shapes here mirror
 * `electron/preload.ts`, which is the side that owns them.
 */
interface Window {
  zavorthDesktop?: {
    platform: string;
    version: string;
    sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
    onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
    voice?: {
      start: () => Promise<boolean>;
      stop: () => Promise<boolean>;
      toggle: () => Promise<boolean>;
      pushFrame: (bytes: Uint8Array) => void;
      endCapture: () => void;
      onEvent: (callback: (event: VoiceDictationPhaseEvent) => void) => () => void;
      onCommand: (callback: (command: 'start' | 'stop') => void) => () => void;
      readConsent: () => Promise<VoiceConsentReadiness>;
      grantConsent: (scope: string) => Promise<VoiceConsentReadiness>;
    };
    islandHotkeys?: {
      get: () => Promise<IslandHotkeysState>;
      set: (action: 'island.dictate', combo: string) => Promise<IslandHotkeySetResult>;
    };
  };
}

/** The state of one capability's grant. */
type VoiceConsentStatus = 'pending' | 'accepted' | 'revoked';

/** One capability and what the operator granted for it. */
interface VoiceConsentCapability {
  scope: string;
  status: VoiceConsentStatus;
  updatedAt: string | null;
}

/** What the operator granted, capability by capability. */
interface VoiceConsentReadiness {
  capabilities: readonly VoiceConsentCapability[];
}

/** How a dictation ended. */
type VoiceDictationOutcomeStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

/** The phase of a dictation. */
type VoiceDictationPhaseEvent =
  | { phase: 'listening' }
  | { phase: 'waveform'; energy: number }
  | { phase: 'capture-ended' }
  | { phase: 'transcript'; text: string }
  | {
      phase: 'result';
      status: VoiceDictationOutcomeStatus;
      transcript: string | null;
      error: string | null;
      pendingConsentScopes: readonly string[];
    };

/** One action row of the hotkey contract. */
interface IslandHotkeyActionState {
  action: 'island.dictate';
  label: string;
  defaults: readonly string[];
  override: string | null;
  effective: readonly string[];
  registered: readonly string[];
  taken: readonly string[];
}

/** The live truth of the hotkey registry. */
interface IslandHotkeysState {
  actions: readonly IslandHotkeyActionState[];
}

/** The answer of a hotkey change. */
interface IslandHotkeySetResult {
  ok: boolean;
  error?: 'unknown_action' | 'invalid_accelerator' | 'conflict' | 'registration_failed';
  effective?: readonly string[];
  registered?: readonly string[];
  taken?: readonly string[];
}
