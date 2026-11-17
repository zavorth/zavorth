export {
  getAudioContext,
  getMasterAudioGain,
  isAudioMuted,
  setAudioMuted,
  toggleAudioMuted,
  resetAudioContextForTesting,
  registerAudioObserver,
  notifyAudioDispatch,
} from './context';

export type { AudioDispatchEvent, AudioDispatchObserver } from './context';

export {
  startPad,
  playTick,
  playSwell,
  playLatch,
  playResolve,
  playWakeSound,
  startThinkingSound,
  stopThinkingSound,
  isThinkingSoundActive,
  playCompletionSound,
} from './scores';

export type { IntroPad } from './scores';

export {
  COMPLETION_SOUND_PRESETS,
  resolveCompletionSoundPreset,
} from './completion';

export type { CompletionSoundPreset } from './completion';
