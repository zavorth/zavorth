import { atom, computed } from 'nanostores';
import type {
  ScreenLeaseHolder,
  ScreenStatusResult,
  ScreenViewerPhase,
} from './botScreenTypes';

export interface BotScreenState {
  readonly available: boolean;
  readonly streaming: boolean;
  readonly holder: ScreenLeaseHolder;
  readonly epoch: number;
  readonly reason: string | null;
  readonly viewerId: string | null;
  readonly frameDataUrl: string | null;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly phase: ScreenViewerPhase;
  readonly takingOver: boolean;
  readonly error: string | null;
}

const INITIAL_STATE: BotScreenState = {
  available: false,
  streaming: false,
  holder: 'none',
  epoch: 0,
  reason: null,
  viewerId: null,
  frameDataUrl: null,
  frameWidth: 0,
  frameHeight: 0,
  phase: 'idle',
  takingOver: false,
  error: null,
};

export const $botScreen = atom<BotScreenState>(INITIAL_STATE);

export const $canDrive = computed($botScreen, (state) => {
  return state.holder === 'human' && state.viewerId !== null && state.phase === 'live';
});

export const $screenUnavailable = computed($botScreen, (state) => {
  return !state.available && state.phase !== 'live';
});

function mergeBotScreen(patch: Partial<BotScreenState>): void {
  const current = $botScreen.get();
  $botScreen.set({ ...current, ...patch });
}

export function applyScreenStatus(status: ScreenStatusResult): void {
  const current = $botScreen.get();
  if (status.epoch < current.epoch) {
    mergeBotScreen({ available: status.available || current.available });
    return;
  }
  const holder: ScreenLeaseHolder = status.holder === null ? 'none' : status.holder;
  mergeBotScreen({
    available: status.available,
    streaming: status.streaming,
    error: null,
    holder,
    epoch: status.epoch,
    reason: status.reason,
    phase:
      status.available && status.streaming
        ? 'live'
        : status.available
          ? current.phase === 'live'
            ? 'live'
            : 'connecting'
          : 'unavailable',
  });
}

export function applyScreenLease(
  holder: ScreenLeaseHolder,
  epoch: number,
  reason: string | null,
): void {
  const current = $botScreen.get();
  if (epoch < current.epoch) {
    return;
  }
  mergeBotScreen({ holder, epoch, reason });
}

export function applyScreenLeaseCommand(
  holder: ScreenLeaseHolder,
  epoch: number,
  options: { readonly viewerId?: string | null } = {},
): void {
  const current = $botScreen.get();
  if (epoch < current.epoch) {
    mergeBotScreen({ takingOver: false });
    return;
  }
  mergeBotScreen({
    holder,
    epoch,
    takingOver: false,
    viewerId: options.viewerId !== undefined ? options.viewerId : current.viewerId,
  });
}

export function setScreenViewerId(viewerId: string): void {
  mergeBotScreen({ viewerId });
}

export function applyScreenFrame(frameDataUrl: string, width: number, height: number): void {
  mergeBotScreen({
    frameDataUrl,
    frameWidth: width,
    frameHeight: height,
    available: true,
    streaming: true,
    phase: 'live',
  });
}

export function setScreenPhase(phase: ScreenViewerPhase): void {
  mergeBotScreen({ phase });
}

export function setScreenTakingOver(takingOver: boolean): void {
  mergeBotScreen({ takingOver });
}

export function setScreenError(error: string | null): void {
  mergeBotScreen({ error });
}

export function clearScreenFrame(): void {
  mergeBotScreen({ frameDataUrl: null, streaming: false });
}

export function resetBotScreen(): void {
  $botScreen.set(INITIAL_STATE);
}
