import { atom, computed } from 'nanostores';
import { persistBoolean, persistString, storedBoolean, storedString } from '@/lib/storage';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export type PetState = 'idle' | 'wave' | 'run' | 'failed' | 'review' | 'jump' | 'waiting';

export interface PetInfo {
  enabled: boolean;
  slug?: string;
  displayName?: string;
  mime?: string;
  spritesheetBase64?: string;
  spritesheetRevision?: string;
  frameW?: number;
  frameH?: number;
  framesPerState?: number;
  framesByState?: Record<string, number>;
  framesByRow?: Record<string, number>;
  loopMs?: number;
  scale?: number;
  stateRows?: string[];
}

export interface PetActivity {
  busy?: boolean;
  awaitingInput?: boolean;
  toolRunning?: boolean;
  reasoning?: boolean;
  error?: boolean;
  justCompleted?: boolean;
  celebrate?: boolean;
}

export interface PetOverlayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PetOverlayOpenRequest {
  bounds: PetOverlayBounds;
  screen?: boolean;
}

export interface PetReaction {
  id: number;
  kind: string;
}

export interface PetOverlayStatePayload {
  info: PetInfo;
  activity: PetActivity;
  busy: boolean;
  awaiting: boolean;
  unread: boolean;
  reaction: PetReaction | null;
}

export type PetOverlayControl =
  | { type: 'pop-in' }
  | { type: 'ready' }
  | { type: 'submit'; text: string }
  | { type: 'bounds'; bounds: PetOverlayBounds }
  | { type: 'open-app' }
  | { type: 'toggle-app' }
  | { type: 'scale'; scale: number };

export const PET_SCALE_MIN = 0.1;
export const PET_SCALE_MAX = 3.0;
export const PET_SCALE_DEFAULT = 0.33;
const WHEEL_SENSITIVITY_COEFFICIENT = 0.0015;

export function clampPetScale(scaleValue: number): number {
  return Math.max(PET_SCALE_MIN, Math.min(PET_SCALE_MAX, scaleValue));
}

export function nextScaleFromWheel(
  currentScale: number | undefined,
  scrollDeltaY: number,
): number {
  const reference = currentScale ?? PET_SCALE_DEFAULT;
  return clampPetScale(reference * Math.exp(-scrollDeltaY * WHEEL_SENSITIVITY_COEFFICIENT));
}

export function derivePetState(activity: PetActivity): PetState {
  if (activity.error) return 'failed';
  if (activity.celebrate) return 'jump';
  if (activity.justCompleted) return 'wave';
  if (activity.awaitingInput) return 'waiting';
  if (activity.toolRunning) return 'run';
  if (activity.reasoning) return 'review';
  if (activity.busy) return 'run';
  return 'idle';
}

export const $petInfo = atom<PetInfo>({ enabled: false });
export const $petActivity = atom<PetActivity>({});
export const $petBusy = atom<boolean>(false);
export const $petAwaiting = atom<boolean>(false);
export const $petUnread = atom<boolean>(false);
export const $petMotion = atom<PetState | null>(null);
export const $petReaction = atom<PetReaction | null>(null);
export const $petActive = computed($petInfo, (info) =>
  Boolean(info.enabled && info.spritesheetBase64),
);

function deriveLivePetState(activity: PetActivity, busy: boolean): PetState {
  const live = activity.busy ?? busy;
  return derivePetState({
    busy: live,
    awaitingInput: activity.awaitingInput,
    toolRunning: live && activity.toolRunning,
    reasoning: live && activity.reasoning,
    error: activity.error,
    justCompleted: activity.justCompleted,
    celebrate: activity.celebrate,
  });
}

export const $petState = computed(
  [$petActivity, $petBusy, $petMotion],
  (activity, busy, motion): PetState => {
    const base = deriveLivePetState(activity, busy);
    return base === 'idle' && motion ? motion : base;
  },
);

export const setPetInfo = (info: PetInfo) => $petInfo.set(info);
export const setPetBusy = (busy: boolean) => $petBusy.set(busy);
export const setPetAwaiting = (awaiting: boolean) => $petAwaiting.set(awaiting);
export const markPetUnread = () => $petUnread.set(true);
export const clearPetUnread = () => $petUnread.set(false);
export const setPetActivity = (next: Partial<PetActivity>) =>
  $petActivity.set({ ...$petActivity.get(), ...next });
export const forwardPetReaction = (kind: string) =>
  $petReaction.set({ id: ($petReaction.get()?.id ?? 0) + 1, kind });

const OVERLAY_ACTIVE_KEY = 'zavorth.companion.overlay_active.v1';
const OVERLAY_BOUNDS_KEY = 'zavorth.companion.overlay_bounds.v1';

export const $petOverlayActive = atom(storedBoolean(OVERLAY_ACTIVE_KEY, false));
$petOverlayActive.subscribe((active) => persistBoolean(OVERLAY_ACTIVE_KEY, active));

function loadSavedBounds(): null | PetOverlayBounds {
  try {
    const raw = storedString(OVERLAY_BOUNDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PetOverlayBounds>;
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return { height: parsed.height, width: parsed.width, x: parsed.x, y: parsed.y };
    }
  } catch (error) { rendererLogger.debug('Ignore malformed persisted bounds.', error); }
  return null;
}

function saveBounds(bounds: PetOverlayBounds): void {
  persistString(OVERLAY_BOUNDS_KEY, JSON.stringify(bounds));
}

const OVERLAY_PAD_X = 100;
const OVERLAY_PAD_Y = 200;
const OVERLAY_MIN_W = 240;
const OVERLAY_MIN_H = 300;

export function overlayWindowSize(
  frameW: number,
  frameH: number,
  scale: number,
): { width: number; height: number } {
  return {
    width: Math.max(OVERLAY_MIN_W, Math.round(frameW * scale + OVERLAY_PAD_X)),
    height: Math.max(OVERLAY_MIN_H, Math.round(frameH * scale + OVERLAY_PAD_Y)),
  };
}

let stateUnsubs: Array<() => void> = [];
let controlUnsub: (() => void) | null = null;
let submitHandler: ((text: string) => void) | null = null;
let openAppHandler: (() => void) | null = null;
let scaleHandler: ((scale: number) => void) | null = null;

function currentPayload(): PetOverlayStatePayload {
  return {
    info: $petInfo.get(),
    activity: $petActivity.get(),
    busy: $petBusy.get(),
    awaiting: $petAwaiting.get(),
    unread: $petUnread.get(),
    reaction: $petReaction.get(),
  };
}

function pushNow(): void {
  getSurfaceDesktopApi()?.petOverlay?.pushState?.(currentPayload());
}

function openOverlay(request: PetOverlayOpenRequest): void {
  const api = getSurfaceDesktopApi()?.petOverlay;
  if (!api || stateUnsubs.length) return;

  $petOverlayActive.set(true);
  void api.open(request).then((res) => {
    if (res?.bounds) {
      saveBounds(res.bounds);
    }
    pushNow();
  });

  stateUnsubs = [
    $petInfo.subscribe(pushNow),
    $petActivity.subscribe(pushNow),
    $petBusy.subscribe(pushNow),
    $petAwaiting.subscribe(pushNow),
    $petUnread.subscribe(pushNow),
    $petReaction.subscribe(pushNow),
  ];
}

export function popOutPet(petRect: PetOverlayBounds): void {
  if ($petOverlayActive.get() || stateUnsubs.length) return;

  const saved = loadSavedBounds();
  if (saved) {
    openOverlay({ bounds: saved, screen: true });
    return;
  }

  const pet = $petInfo.get();
  const { width, height } = overlayWindowSize(
    pet.frameW ?? 192,
    pet.frameH ?? 208,
    pet.scale ?? PET_SCALE_DEFAULT,
  );
  const x = Math.round(petRect.x - (width - petRect.width) / 2);
  const y = Math.round(petRect.y - (height - petRect.height) / 2);

  openOverlay({ bounds: { height, width, x, y }, screen: false });
}

export function restorePetOverlay(): void {
  if (!getSurfaceDesktopApi()?.petOverlay || !$petOverlayActive.get() || stateUnsubs.length) {
    return;
  }
  const saved = loadSavedBounds();
  if (!saved) {
    $petOverlayActive.set(false);
    return;
  }
  openOverlay({ bounds: saved, screen: true });
}

export function popInPet(): void {
  for (const off of stateUnsubs) {
    off();
  }
  stateUnsubs = [];
  $petOverlayActive.set(false);
  void getSurfaceDesktopApi()?.petOverlay?.close?.();
}

export function setPetOverlaySubmitHandler(fn: ((text: string) => void) | null): void {
  submitHandler = fn;
}

export function setPetOverlayOpenAppHandler(fn: (() => void) | null): void {
  openAppHandler = fn;
}

export function setPetOverlayScaleHandler(fn: ((scale: number) => void) | null): void {
  scaleHandler = fn;
}

export function initPetOverlayBridge(): () => void {
  const api = getSurfaceDesktopApi()?.petOverlay;
  if (!api || controlUnsub) {
    return () => {};
  }

  controlUnsub = api.onControl((rawPayload: unknown) => {
    if (!rawPayload || typeof rawPayload !== 'object') return;
    const payload = rawPayload as PetOverlayControl;
    if (payload?.type === 'pop-in') {
      popInPet();
    } else if (payload?.type === 'ready') {
      pushNow();
    } else if (payload?.type === 'submit' && typeof payload.text === 'string') {
      submitHandler?.(payload.text);
    } else if (payload?.type === 'bounds' && payload.bounds) {
      saveBounds(payload.bounds);
    } else if (payload?.type === 'scale' && typeof payload.scale === 'number') {
      scaleHandler?.(payload.scale);
    } else if (payload?.type === 'open-app') {
      clearPetUnread();
      openAppHandler?.();
    }
  });

  return () => {
    controlUnsub?.();
    controlUnsub = null;
  };
}

export function createRendererLoopPauseController(
  onChange: () => void,
  { pauseWhenUnfocused = false } = {},
) {
  let windowFocused = typeof document !== 'undefined' ? document.hasFocus() : true;

  const onVisibilityChange = () => onChange();
  const onBlur = () => {
    if (windowFocused) {
      windowFocused = false;
      onChange();
    }
  };
  const onFocus = () => {
    if (!windowFocused) {
      windowFocused = true;
      onChange();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (pauseWhenUnfocused && typeof window !== 'undefined') {
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
  }

  return {
    dispose: () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('focus', onFocus);
      }
    },
    isPaused: () =>
      (typeof document !== 'undefined' && document.visibilityState === 'hidden') ||
      (pauseWhenUnfocused && !windowFocused),
  };
}
