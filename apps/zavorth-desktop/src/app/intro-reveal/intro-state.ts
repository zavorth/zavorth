import { atom } from 'nanostores';
import { persistBoolean, readKey, storedBoolean, writeKey } from '@/lib/storage';
import { getSurfaceDesktopApi } from '../surface-bridge';

const HAPTICS_MUTED_KEY = 'zavorth-haptics-muted-v1';
const SEEN_KEY = 'zavorth-intro-reveal-seen-v1';

export const $hapticsMuted = atom<boolean>(storedBoolean(HAPTICS_MUTED_KEY, false));

export function setHapticsMuted(muted: boolean): void {
  $hapticsMuted.set(muted);
  persistBoolean(HAPTICS_MUTED_KEY, muted);
}

export function isOnboardingEnabled(): boolean {
  return true;
}

export type IntroRevealPhase = 'hidden' | 'playing' | 'leaving';

export interface IntroRevealState {
  readonly phase: IntroRevealPhase;
}

const INITIAL: IntroRevealState = { phase: 'hidden' };

export const $introReveal = atom<IntroRevealState>(INITIAL);

export function hasSeenIntroReveal(): boolean {
  return readKey(SEEN_KEY) === '1';
}

export function markIntroRevealSeen(): void {
  writeKey(SEEN_KEY, '1');
}

export function isIntroRevealEnabled(): boolean {
  return isOnboardingEnabled() && getSurfaceDesktopApi()?.skipIntro !== true;
}

export function isIntroRevealSkipped(): boolean {
  return isOnboardingEnabled() && getSurfaceDesktopApi()?.skipIntro === true;
}

export function shouldPlayFirstRunIntro(firstRunSkipped: boolean): boolean {
  return isIntroRevealEnabled() && !firstRunSkipped && !hasSeenIntroReveal();
}

export function startIntroReveal(): void {
  if (!isIntroRevealEnabled() || $introReveal.get().phase !== 'hidden') {
    return;
  }
  $introReveal.set({ phase: 'playing' });
  void getSurfaceDesktopApi()?.introReveal?.open({ hideMain: true }).catch(finishIntroReveal);
}

export function leaveIntroReveal(): void {
  if ($introReveal.get().phase === 'playing') {
    $introReveal.set({ phase: 'leaving' });
  }
}

export function finishIntroReveal(): void {
  if ($introReveal.get().phase === 'hidden') {
    return;
  }
  writeKey(SEEN_KEY, '1');
  $introReveal.set(INITIAL);
  void getSurfaceDesktopApi()?.introReveal?.close({ showMain: true }).catch(() => undefined);
}

export function installIntroRevealBridgeListeners(): () => void {
  const bridge = getSurfaceDesktopApi()?.introReveal;
  const offSkip = bridge?.onSkip?.(leaveIntroReveal);
  const offClosed = bridge?.onClosed?.(finishIntroReveal);

  return () => {
    offSkip?.();
    offClosed?.();
  };
}
