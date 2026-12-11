import { atom } from 'nanostores';
import type {
  CompanionAttachmentItem,
  CompanionPhase,
  DockMode,
  DockViewType,
  FloatingSurfaceConfig,
  FloatingSurfaceInstance,
  FloatingSurfaceState,
  FloatingSurfaceType,
  FloatingSurfaceWindowController,
  FloatingSurfaceWindowSpec,
  IslandViewPayload,
  QuickEntrySessionOption,
  SentinelMood,
  WakeIndicatorVoiceStatus,
  ZavorthHost,
  ZavorthHostCapabilities,
  ZavorthHostEnvironment,
} from '@zavorth/ui';
import { createFloatingSurface, createHost } from '@zavorth/ui';
import { localeStore } from '../i18n/LocaleBus';
import {
  customThemeStore,
  setCustomPreset,
  setDisplayPreference,
} from '../theme/CustomThemeBus';
import { reducedMotionStore } from './ReducedMotionDetector';

// ── Surface State Stores ───────────────────────────────────────────────────

export const islandSurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const hudSurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const hudClickThroughStore = atom<boolean>(false);

export function toggleHudClickThrough(): boolean {
  const next = !hudClickThroughStore.get();
  hudClickThroughStore.set(next);
  return next;
}
export const companionSurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const quickEntrySurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const wakeIndicatorSurfaceStateStore = atom<FloatingSurfaceState>('hidden');

export const islandModeStore = atom<DockMode>('compact');
export const islandViewStore = atom<DockViewType>('overview');
export const islandMoodStore = atom<SentinelMood>('working');

export const companionMoodStore = atom<SentinelMood>('idle');
export const companionMessageStore = atom<string>('Ready to assist with your projects.');
export const companionPhaseStore = atom<CompanionPhase>('composer');
export const companionStreamingStore = atom<boolean>(false);
export const companionResponseStore = atom<string>('');
export const companionTranscriptStore = atom<string>('');
export const companionAttachmentsStore = atom<readonly CompanionAttachmentItem[]>([]);
export const companionVoiceMutedStore = atom<boolean>(false);
export const companionCaptureErrorStore = atom<string | null>(null);

export const wakeIndicatorVoiceStatusStore = atom<WakeIndicatorVoiceStatus>('idle');
export const wakeIndicatorTranscriptStore = atom<string>('');

export const quickEntryTargetStore = atom<string>('current');
export const quickEntryConnectedStore = atom<boolean>(false);
export const quickEntrySessionsStore = atom<readonly QuickEntrySessionOption[]>([]);

// ── Surface Registry & Controller ──────────────────────────────────────────

import { desktopBridge } from '../bridge/DesktopBridge';
import {
  SURFACE_IPC_CHANNELS,
  type SurfaceActionDispatch,
  type SurfaceBootstrapPayload,
  type SurfaceManagedDescriptor,
  type SurfaceOperationResult,
} from '../../../electron/bridge/IpcContracts.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export const islandViewPayloadStore = atom<IslandViewPayload>({});
export const nativeOwnedSurfacesStore = atom<readonly FloatingSurfaceType[]>([]);
export const surfaceActionLogStore = atom<readonly SurfaceActionDispatch[]>([]);
export const surfaceActionPendingStore = atom<boolean>(false);
export const surfaceActionErrorStore = atom<string | null>(null);
export const surfaceActionErrorDetailStore = atom<string | null>(null);
export const surfaceSyncErrorStore = atom<string | null>(null);
export const mailReadIdsStore = atom<readonly string[]>(
  typeof localStorage !== 'undefined'
    ? (() => {
        try {
          const raw = localStorage.getItem('zavorth.surfaces.mail_read_ids');
          const parsed = raw ? (JSON.parse(raw) as unknown) : [];
          return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
        } catch {
          return [];
        }
      })()
    : [],
);
let surfaceActionSequence = 0;

export function markMailItemRead(mailId: string): void {
  const normalized = mailId.trim();
  if (!normalized) return;
  const current = mailReadIdsStore.get();
  if (!current.includes(normalized)) {
    const next = [...current, normalized];
    mailReadIdsStore.set(next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('zavorth.surfaces.mail_read_ids', JSON.stringify(next));
      } catch (error) { rendererLogger.debug('Ignore quota errors on telemetry cache', error); }
    }
  }
  import('../settings/DomainRuntimeConsumers')
    .then((mod) => mod.markGatewayMailRead(normalized))
    .catch(() => {});
}

export function setNativeOwnedSurface(type: FloatingSurfaceType, owned: boolean): void {
  const current = nativeOwnedSurfacesStore.get();
  if (owned) {
    if (!current.includes(type)) {
      nativeOwnedSurfacesStore.set([...current, type]);
    }
  } else if (current.includes(type)) {
    nativeOwnedSurfacesStore.set(current.filter((item) => item !== type));
  }
}

export function buildSurfaceBootstrapPayload(type: FloatingSurfaceType): Record<string, unknown> {
  if (type === 'island') {
    return {
      mode: islandModeStore.get(),
      view: islandViewStore.get(),
      mood: islandMoodStore.get(),
      timerSec: islandTimerSecStore.get(),
      viewPayload: islandViewPayloadStore.get(),
    };
  }
  if (type === 'hud') {
    return { transcript: hudTranscriptStore.get() };
  }
  if (type === 'companion') {
    return {
      mood: companionMoodStore.get(),
      message: companionMessageStore.get(),
      phase: companionPhaseStore.get(),
      streaming: companionStreamingStore.get(),
      responseText: companionResponseStore.get(),
      transcript: companionTranscriptStore.get(),
      attachments: companionAttachmentsStore.get(),
      voiceMuted: companionVoiceMutedStore.get(),
      captureError: companionCaptureErrorStore.get(),
    };
  }
  if (type === 'wake-indicator') {
    return {
      voiceStatus: wakeIndicatorVoiceStatusStore.get(),
      transcript: wakeIndicatorTranscriptStore.get(),
    };
  }
  return {
    target: quickEntryTargetStore.get(),
    connected: quickEntryConnectedStore.get(),
    sessions: quickEntrySessionsStore.get(),
    visible: isFloatingSurfaceActive('quick-entry'),
  };
}

function normalizeQuickEntrySessions(value: unknown): readonly QuickEntrySessionOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate.id !== 'string' || !candidate.id || typeof candidate.title !== 'string') {
      return [];
    }
    return [{ id: candidate.id, title: candidate.title }];
  });
}

export function applySurfaceBootstrapPayload(
  type: FloatingSurfaceType,
  payload: Readonly<Record<string, unknown>>,
): void {
  if (type === 'island') {
    if (typeof payload.mode === 'string') islandModeStore.set(payload.mode as DockMode);
    if (typeof payload.view === 'string') islandViewStore.set(payload.view as DockViewType);
    if (typeof payload.mood === 'string') islandMoodStore.set(payload.mood as SentinelMood);
    if (typeof payload.timerSec === 'number') islandTimerSecStore.set(payload.timerSec);
    if (payload.viewPayload && typeof payload.viewPayload === 'object') {
      islandViewPayloadStore.set(payload.viewPayload as IslandViewPayload);
    }
  } else if (type === 'hud') {
    if (Array.isArray(payload.transcript)) {
      hudTranscriptStore.set(
        payload.transcript as readonly { readonly id: string; readonly text: string; readonly timestamp: number }[],
      );
    }
  } else if (type === 'companion') {
    if (typeof payload.mood === 'string') companionMoodStore.set(payload.mood as SentinelMood);
    if (typeof payload.message === 'string') companionMessageStore.set(payload.message);
    if (typeof payload.phase === 'string') companionPhaseStore.set(payload.phase as CompanionPhase);
    if (typeof payload.streaming === 'boolean') companionStreamingStore.set(payload.streaming);
    if (typeof payload.responseText === 'string') companionResponseStore.set(payload.responseText);
    if (typeof payload.transcript === 'string') companionTranscriptStore.set(payload.transcript);
    if (Array.isArray(payload.attachments)) {
      companionAttachmentsStore.set(payload.attachments as readonly CompanionAttachmentItem[]);
    }
    if (typeof payload.voiceMuted === 'boolean') companionVoiceMutedStore.set(payload.voiceMuted);
    if (typeof payload.captureError === 'string' || payload.captureError === null) {
      companionCaptureErrorStore.set(payload.captureError);
    }
  } else if (type === 'wake-indicator') {
    if (typeof payload.voiceStatus === 'string') {
      wakeIndicatorVoiceStatusStore.set(payload.voiceStatus as WakeIndicatorVoiceStatus);
    }
    if (typeof payload.transcript === 'string') wakeIndicatorTranscriptStore.set(payload.transcript);
  } else if (type === 'quick-entry') {
    if (typeof payload.target === 'string') quickEntryTargetStore.set(payload.target);
    quickEntryConnectedStore.set(payload.connected === true);
    quickEntrySessionsStore.set(normalizeQuickEntrySessions(payload.sessions));
    if (typeof payload.visible === 'boolean') {
      getOrCreateFloatingSurface(type).restore(payload.visible ? 'visible' : 'hidden');
    }
  }
}

export async function dispatchSurfaceAction(
  type: FloatingSurfaceType,
  action: string,
  data?: Readonly<Record<string, unknown>>,
): Promise<SurfaceOperationResult> {
  surfaceActionSequence += 1;
  const dispatch: SurfaceActionDispatch = {
    id: `surface-${type}`,
    requestId: `surface-action-${Date.now()}-${surfaceActionSequence}`,
    type,
    action,
    data: type === 'island'
      ? { ...islandViewPayloadStore.get(), ...data }
      : data,
  };
  surfaceActionLogStore.set([...surfaceActionLogStore.get(), dispatch]);
  surfaceActionPendingStore.set(true);
  surfaceActionErrorStore.set(null);
  surfaceActionErrorDetailStore.set(null);
  if (!desktopBridge.isElectron) {
    surfaceActionPendingStore.set(false);
    surfaceActionErrorStore.set('surface.host_unavailable');
    surfaceActionErrorDetailStore.set('surface.host_unavailable');
    return { ok: false, id: dispatch.id, error: 'Native surface actions require Electron' };
  }
  try {
    const result = await desktopBridge.sendIpc<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.ACTION, dispatch);
    if (!result?.ok) {
      surfaceActionErrorStore.set('surface.action_failed');
      surfaceActionErrorDetailStore.set(result && !result.ok ? result.error : 'surface.action_failed');
    }
    return result ?? { ok: false, id: dispatch.id, error: 'No surface action acknowledgement' };
  } catch {
    surfaceActionErrorStore.set('surface.action_failed');
    surfaceActionErrorDetailStore.set('surface.action_failed');
    return { ok: false, id: dispatch.id, error: 'Surface action IPC failed' };
  } finally {
    surfaceActionPendingStore.set(false);
  }
}

export function startNativeSurfaceSynchronization(): () => void {
  if (!desktopBridge.isElectron) return () => {};
  const subscriptions = [
    islandModeStore,
    islandViewStore,
    islandMoodStore,
    islandTimerSecStore,
    islandViewPayloadStore,
    hudTranscriptStore,
    companionMoodStore,
    companionMessageStore,
    companionPhaseStore,
    companionStreamingStore,
    companionResponseStore,
    companionTranscriptStore,
    companionAttachmentsStore,
    companionVoiceMutedStore,
    companionCaptureErrorStore,
    wakeIndicatorVoiceStatusStore,
    wakeIndicatorTranscriptStore,
    quickEntryTargetStore,
    quickEntryConnectedStore,
    quickEntrySessionsStore,
    quickEntrySurfaceStateStore,
    nativeOwnedSurfacesStore,
  ];
  const publish = () => {
    for (const type of nativeOwnedSurfacesStore.get()) {
      void desktopBridge.sendIpc<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.UPDATE_PAYLOAD, {
        id: `surface-${type}`,
        payload: buildSurfaceBootstrapPayload(type),
      }).then((result) => {
        surfaceSyncErrorStore.set(result?.ok ? null : 'surface.sync_failed');
      }).catch(() => surfaceSyncErrorStore.set('surface.sync_failed'));
    }
  };
  const unsubscribers = subscriptions.map((store) => store.subscribe(publish));
  publish();
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export async function bootstrapDedicatedSurfaceWindow(
  type: FloatingSurfaceType,
  surfaceId?: string,
): Promise<() => void> {
  const storeMap: Record<FloatingSurfaceType, typeof islandSurfaceStateStore> = {
    island: islandSurfaceStateStore,
    hud: hudSurfaceStateStore,
    companion: companionSurfaceStateStore,
    'quick-entry': quickEntrySurfaceStateStore,
    'wake-indicator': wakeIndicatorSurfaceStateStore,
  };
  const surface = getOrCreateFloatingSurface(type);
  surface.restore();
  storeMap[type]?.set(surface.getState());

  if (!desktopBridge.isElectron) {
    return () => {};
  }

  try {
    const boot = await desktopBridge.sendIpc<SurfaceBootstrapPayload | null>(
      SURFACE_IPC_CHANNELS.GET_BOOTSTRAP,
      { id: surfaceId ?? `surface-${type}` },
    );
    if (boot?.payload) {
      applySurfaceBootstrapPayload(type, boot.payload);
    }
  } catch (err) {
    rendererLogger.warn('[FloatingSurfaceBus] Failed to fetch dedicated surface bootstrap:', err);
  }

  return desktopBridge.onIpc(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED, (raw: unknown) => {
    const msg = raw as { type?: string; payload?: Readonly<Record<string, unknown>> } | null;
    if (msg && msg.type === type && msg.payload) {
      applySurfaceBootstrapPayload(type, msg.payload);
    }
  });
}

export const ALL_DOCK_VIEWS: readonly DockViewType[] = [
  'overview',
  'empty',
  'approval',
  'question',
  'error',
  'finished',
  'confused',
  'note',
  'settings',
  'upload',
  'uploading',
  'choose',
  'prompt',
  'searching',
  'result',
  'mail',
  'plan',
  'greeting',
];

const surfaceInstances = new Map<FloatingSurfaceType, FloatingSurfaceInstance>();
export const hudTranscriptStore = atom<readonly { readonly id: string; readonly text: string; readonly timestamp: number }[]>([]);
export const islandTimerSecStore = atom<number>(0);

export function ingestHudTranscriptLine(id: string, text: string): void {
  const current = hudTranscriptStore.get();
  if (current.some((item) => item.id === id)) return;
  hudTranscriptStore.set([...current, { id, text, timestamp: Date.now() }]);
}

export function clearHudTranscript(): void {
  hudTranscriptStore.set([]);
}

/**
 * Creates the ZavorthHost implementation for desktop floating surfaces (ADR-007).
 * Single window owner architecture: zero BrowserWindow calls inside UI components.
 * Native Electron IPC confirmation is required for all surface window mutations.
 */
export function createDesktopSurfaceHost(
  customCapabilities?: Partial<ZavorthHostCapabilities>,
): ZavorthHost {
  const windowController: FloatingSurfaceWindowController = {
    openSurface: async (spec: FloatingSurfaceWindowSpec) => {
      if (!desktopBridge.isElectron) {
        return {
          id: spec.id,
          ok: false,
          error: 'Native floating surface window host is unavailable outside Electron',
        };
      }
      const res = await desktopBridge.sendIpc<SurfaceOperationResult>(
        SURFACE_IPC_CHANNELS.OPEN,
        {
          ...spec,
          payload: {
            ...buildSurfaceBootstrapPayload(spec.surfaceType),
            ...(spec.surfaceType === 'quick-entry' ? { visible: true } : {}),
          },
        },
      );
      if (!res || !res.ok) {
        return {
          id: spec.id,
          ok: false,
          error: res && !res.ok ? res.error : 'Native surface open failed without confirmation',
        };
      }
      setNativeOwnedSurface(spec.surfaceType, true);
      return { id: res.id, ok: true };
    },

    hideSurface: async (id: string) => {
      if (!desktopBridge.isElectron) {
        throw new Error('Native floating surface window host is unavailable outside Electron');
      }
      const res = await desktopBridge.sendIpc<SurfaceOperationResult>(
        SURFACE_IPC_CHANNELS.HIDE,
        { id },
      );
      if (!res || !res.ok) {
        throw new Error(res && !res.ok ? res.error : `Failed to hide native surface '${id}'`);
      }
    },

    closeSurface: async (id: string) => {
      if (!desktopBridge.isElectron) {
        throw new Error('Native floating surface window host is unavailable outside Electron');
      }
      const res = await desktopBridge.sendIpc<SurfaceOperationResult>(
        SURFACE_IPC_CHANNELS.CLOSE,
        { id },
      );
      if (!res || !res.ok) {
        throw new Error(res && !res.ok ? res.error : `Failed to close native surface '${id}'`);
      }
      const surfaceType = id.replace(/^surface-/, '') as FloatingSurfaceType;
      setNativeOwnedSurface(surfaceType, false);
    },

    updateGeometry: async (
      id: string,
      geometry: { width?: number; height?: number; x?: number; y?: number },
    ) => {
      if (!desktopBridge.isElectron) {
        throw new Error('Native floating surface window host is unavailable outside Electron');
      }
      const res = await desktopBridge.sendIpc<SurfaceOperationResult>(
        SURFACE_IPC_CHANNELS.UPDATE_GEOMETRY,
        { id, geometry },
      );
      if (!res || !res.ok) {
        throw new Error(res && !res.ok ? res.error : `Failed to update geometry for '${id}'`);
      }
    },

    setAlwaysOnTop: async (id: string, alwaysOnTop: boolean) => {
      if (!desktopBridge.isElectron) {
        throw new Error('Native floating surface window host is unavailable outside Electron');
      }
      const res = await desktopBridge.sendIpc<SurfaceOperationResult>(
        SURFACE_IPC_CHANNELS.SET_ALWAYS_ON_TOP,
        { id, alwaysOnTop },
      );
      if (!res || !res.ok) {
        throw new Error(res && !res.ok ? res.error : `Failed to set alwaysOnTop for '${id}'`);
      }
    },

    listOpenSurfaces: async () => {
      if (!desktopBridge.isElectron) {
        return [];
      }
      const list = await desktopBridge.sendIpc<readonly SurfaceManagedDescriptor[]>(
        SURFACE_IPC_CHANNELS.LIST,
      );
      return Array.isArray(list) ? list.map((entry) => entry.id) : [];
    },
  };

  const capabilities: ZavorthHostCapabilities = {
    kind: 'desktop',
    floatingSurfaces: windowController,
    ...customCapabilities,
  };

  const environment: ZavorthHostEnvironment = {
    locale: localeStore.get(),
    themeMode: customThemeStore.get().mode === 'light' ? 'light' : 'dark',
    themeSkinId: customThemeStore.get().preset,
    setThemeMode: (mode) => setDisplayPreference('mode', mode),
    setThemeSkin: (skinId) => setCustomPreset(skinId),
  };

  return createHost(capabilities, environment);
}

export const desktopZavorthHost = createDesktopSurfaceHost();

/**
 * Resolves or creates a floating surface instance using ZavorthHost.
 */
export function getOrCreateFloatingSurface(
  type: FloatingSurfaceType,
  host: ZavorthHost = desktopZavorthHost,
  customConfig?: Partial<FloatingSurfaceConfig>,
): FloatingSurfaceInstance {
  const existing = surfaceInstances.get(type);
  if (existing) {
    return existing;
  }

  const storeMap: Record<FloatingSurfaceType, typeof islandSurfaceStateStore> = {
    island: islandSurfaceStateStore,
    hud: hudSurfaceStateStore,
    companion: companionSurfaceStateStore,
    'quick-entry': quickEntrySurfaceStateStore,
    'wake-indicator': wakeIndicatorSurfaceStateStore,
  };

  const targetStore = storeMap[type];

  const instance = createFloatingSurface(host, {
    id: `surface-${type}`,
    surfaceType: type,
    reducedMotion: reducedMotionStore.get(),
    supportsWebAudio: true,
    ...customConfig,
  });

  instance.subscribe((_from, to) => {
    targetStore.set(to);
  });

  surfaceInstances.set(type, instance);
  return instance;
}

// ── Surface Operations ─────────────────────────────────────────────────────

export function showFloatingSurface(type: FloatingSurfaceType, payload?: unknown): void {
  const surface = getOrCreateFloatingSurface(type);
  surface.show(payload);
}

export function hideFloatingSurface(type: FloatingSurfaceType, reason?: string): void {
  const surface = getOrCreateFloatingSurface(type);
  surface.hide(reason);
}

export function toggleFloatingSurface(type: FloatingSurfaceType): void {
  const surface = getOrCreateFloatingSurface(type);
  if (surface.getState() === 'visible' || surface.getState() === 'entering') {
    surface.hide('user-toggle');
  } else {
    surface.show();
  }
}

export function isFloatingSurfaceActive(type: FloatingSurfaceType): boolean {
  const surface = surfaceInstances.get(type);
  if (!surface) return false;
  const state = surface.getState();
  return state === 'visible' || state === 'entering';
}

// ── Voice Wake Indicator Helpers ───────────────────────────────────────────

export function activateWakeIndicator(transcript = ''): void {
  wakeIndicatorVoiceStatusStore.set('detected');
  wakeIndicatorTranscriptStore.set(transcript);
  showFloatingSurface('wake-indicator');
}

export function syncWakeIndicatorWithVoice(
  active: boolean,
  status: WakeIndicatorVoiceStatus,
  transcript = '',
): void {
  if (!active) {
    wakeIndicatorVoiceStatusStore.set('idle');
    wakeIndicatorTranscriptStore.set('');
    hideFloatingSurface('wake-indicator', 'voice-inactive');
    return;
  }

  wakeIndicatorVoiceStatusStore.set(status);
  wakeIndicatorTranscriptStore.set(transcript);
  showFloatingSurface('wake-indicator');
}

export function clearWakeIndicator(): void {
  wakeIndicatorVoiceStatusStore.set('idle');
  wakeIndicatorTranscriptStore.set('');
  hideFloatingSurface('wake-indicator', 'cleared');
}

// ── Quick Entry Submit Bridge ──────────────────────────────────────────────

type QuickEntrySubmitHandler = (payload: {
  text: string;
  target: string;
}) => Promise<boolean> | boolean;
let quickEntrySubmitListener: QuickEntrySubmitHandler | null = null;

export function setQuickEntrySubmitHandler(handler: QuickEntrySubmitHandler | null): void {
  quickEntrySubmitListener = handler;
}

export async function submitQuickEntryPrompt(text: string, target = 'current'): Promise<boolean> {
  if (!quickEntrySubmitListener) return false;
  try {
    const delivered = await quickEntrySubmitListener({ text, target });
    if (!delivered) return false;
    hideFloatingSurface('quick-entry', 'submitted');
    return true;
  } catch (error: unknown) {
    rendererLogger.error('[FloatingSurfaceBus] Quick Entry submission failed:', error);
    return false;
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as { __zavorthSurfaces?: unknown }).__zavorthSurfaces = {
    show: showFloatingSurface,
    hide: hideFloatingSurface,
    toggle: toggleFloatingSurface,
    activateWakeIndicator,
    islandState: islandSurfaceStateStore,
    hudState: hudSurfaceStateStore,
    companionState: companionSurfaceStateStore,
    quickEntryState: quickEntrySurfaceStateStore,
    wakeIndicatorState: wakeIndicatorSurfaceStateStore,
  };
}

