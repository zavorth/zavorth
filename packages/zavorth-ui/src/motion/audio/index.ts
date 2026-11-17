export {
  getAudioContext,
  getMasterAudioGain,
  isAudioMuted,
  setAudioMuted,
  toggleAudioMuted,
  resetAudioContextForTesting,
} from './context';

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
