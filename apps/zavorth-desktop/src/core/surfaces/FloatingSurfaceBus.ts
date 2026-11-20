import { atom } from 'nanostores';
import type {
  DockMode,
  DockViewType,
  FloatingSurfaceConfig,
  FloatingSurfaceInstance,
  FloatingSurfaceState,
  FloatingSurfaceType,
  FloatingSurfaceWindowController,
  FloatingSurfaceWindowSpec,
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
export const companionSurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const quickEntrySurfaceStateStore = atom<FloatingSurfaceState>('hidden');
export const wakeIndicatorSurfaceStateStore = atom<FloatingSurfaceState>('hidden');

export const islandModeStore = atom<DockMode>('compact');
export const islandViewStore = atom<DockViewType>('overview');
export const islandMoodStore = atom<SentinelMood>('working');

export const companionMoodStore = atom<SentinelMood>('idle');
export const companionMessageStore = atom<string>('Ready to assist with your projects.');

export const wakeIndicatorVoiceStatusStore = atom<WakeIndicatorVoiceStatus>('idle');
export const wakeIndicatorTranscriptStore = atom<string>('');

export const quickEntryTargetStore = atom<string>('current');

// ── Surface Registry & Controller ──────────────────────────────────────────

const surfaceInstances = new Map<FloatingSurfaceType, FloatingSurfaceInstance>();
const openSurfaceWindows = new Set<string>();

/**
 * Creates the ZavorthHost implementation for desktop floating surfaces (ADR-007).
 * Single window owner architecture: zero BrowserWindow calls inside UI components.
 */
export function createDesktopSurfaceHost(
  customCapabilities?: Partial<ZavorthHostCapabilities>,
): ZavorthHost {
  const windowController: FloatingSurfaceWindowController = {
    openSurface: async (spec: FloatingSurfaceWindowSpec) => {
      openSurfaceWindows.add(spec.id);
      if (typeof window !== 'undefined' && window.zavorthDesktop?.sendIpc) {
        try {
          await window.zavorthDesktop.sendIpc('surface:open', spec);
        } catch {
          // Graceful fallback to overlay presentation in dev / test mode
        }
      }
      return { id: spec.id, ok: true };
    },

    closeSurface: async (id: string) => {
      openSurfaceWindows.delete(id);
      if (typeof window !== 'undefined' && window.zavorthDesktop?.sendIpc) {
        try {
          await window.zavorthDesktop.sendIpc('surface:close', { id });
        } catch {
          // Graceful fallback
        }
      }
    },

    updateGeometry: async (
      id: string,
      geometry: { width?: number; height?: number; x?: number; y?: number },
    ) => {
      if (typeof window !== 'undefined' && window.zavorthDesktop?.sendIpc) {
        try {
          await window.zavorthDesktop.sendIpc('surface:updateGeometry', { id, geometry });
        } catch {
          // Graceful fallback
        }
      }
    },

    setAlwaysOnTop: async (id: string, alwaysOnTop: boolean) => {
      if (typeof window !== 'undefined' && window.zavorthDesktop?.sendIpc) {
        try {
          await window.zavorthDesktop.sendIpc('surface:setAlwaysOnTop', { id, alwaysOnTop });
        } catch {
          // Graceful fallback
        }
      }
    },

    listOpenSurfaces: async () => Array.from(openSurfaceWindows),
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

type QuickEntrySubmitHandler = (payload: { text: string; target: string }) => void;
let quickEntrySubmitListener: QuickEntrySubmitHandler | null = null;

export function setQuickEntrySubmitHandler(handler: QuickEntrySubmitHandler | null): void {
  quickEntrySubmitListener = handler;
}

export function submitQuickEntryPrompt(text: string, target = 'current'): void {
  if (quickEntrySubmitListener) {
    quickEntrySubmitListener({ text, target });
  }
  hideFloatingSurface('quick-entry', 'submitted');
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

