// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAudioContext,
  getMasterAudioGain,
  isAudioMuted,
  isThinkingSoundActive,
  playCompletionSound,
  playLatch,
  playResolve,
  playSwell,
  playTick,
  playWakeSound,
  setAudioMuted,
  startPad,
  startThinkingSound,
  stopThinkingSound,
  toggleAudioMuted,
} from '../src/motion';
import { resetAudioContextForTesting } from '../src/motion/audio/context';

describe('Audio Context & Sovereign Mute Policy', () => {
  beforeEach(() => {
    resetAudioContextForTesting();
  });

  afterEach(() => {
    resetAudioContextForTesting();
    stopThinkingSound();
  });

  it('is strictly muted by default according to ADR-004', () => {
    expect(isAudioMuted()).toBe(true);
    expect(getAudioContext()).toBeNull();
    expect(getMasterAudioGain()).toBeNull();
  });

  it('updates mute state when setAudioMuted or toggleAudioMuted is called', () => {
    expect(isAudioMuted()).toBe(true);
    setAudioMuted(false);
    expect(isAudioMuted()).toBe(false);
    expect(toggleAudioMuted()).toBe(true);
    expect(isAudioMuted()).toBe(true);
  });
});

describe('WebAudio Synthesized Cues', () => {
  let mockDestination: Record<string, unknown>;
  let mockGainNode: {
    gain: {
      value: number;
      setValueAtTime: ReturnType<typeof vi.fn>;
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
      setTargetAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
  };
  let mockOscillator: {
    type: string;
    frequency: {
      value: number;
      setValueAtTime: ReturnType<typeof vi.fn>;
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    };
    detune: { value: number };
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  };
  let mockFilter: {
    type: string;
    frequency: {
      value: number;
      cancelScheduledValues: ReturnType<typeof vi.fn>;
      setTargetAtTime: ReturnType<typeof vi.fn>;
    };
    Q: { value: number };
    connect: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    resetAudioContextForTesting();

    mockDestination = {};
    mockGainNode = {
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    mockOscillator = {
      type: 'sine',
      frequency: {
        value: 440,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      detune: { value: 0 },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    mockFilter = {
      type: 'lowpass',
      frequency: {
        value: 600,
        cancelScheduledValues: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
      Q: { value: 0.4 },
      connect: vi.fn(),
    };

    class MockAudioContext {
      public state = 'running';
      public currentTime = 10;
      public destination = mockDestination;
      public createGain = vi.fn().mockReturnValue(mockGainNode);
      public createOscillator = vi.fn().mockReturnValue(mockOscillator);
      public createBiquadFilter = vi.fn().mockReturnValue(mockFilter);
      public resume = vi.fn().mockResolvedValue(undefined);
      public close = vi.fn().mockResolvedValue(undefined);
    }

    vi.stubGlobal('AudioContext', MockAudioContext);
  });

  afterEach(() => {
    resetAudioContextForTesting();
    stopThinkingSound();
    vi.unstubAllGlobals();
  });

  it('remains silent and performs zero WebAudio allocations while muted', () => {
    playTick();
    playSwell();
    playLatch();
    playResolve();
    playWakeSound();
    playCompletionSound();
    const pad = startPad();
    pad.setLevel(0.8);
    pad.stop();

    expect(getAudioContext()).toBeNull();
  });

  it('synthesizes cues when unmuted', () => {
    setAudioMuted(false);

    playTick();
    expect(mockOscillator.start).toHaveBeenCalled();
    expect(mockOscillator.stop).toHaveBeenCalled();

    playWakeSound();
    expect(mockOscillator.start).toHaveBeenCalled();

    playCompletionSound();
    expect(mockOscillator.start).toHaveBeenCalled();

    playLatch();
    playResolve();
    playSwell();

    const pad = startPad();
    pad.setLevel(0.5);
    pad.stop();
    expect(mockFilter.frequency.setTargetAtTime).toHaveBeenCalled();
  });

  it('manages thinking sound generator lifecycle', () => {
    vi.useFakeTimers();
    expect(isThinkingSoundActive()).toBe(false);

    // Muted by default -> starting does not activate loop
    startThinkingSound();
    expect(isThinkingSoundActive()).toBe(false);

    setAudioMuted(false);
    startThinkingSound();
    expect(isThinkingSoundActive()).toBe(true);

    vi.advanceTimersByTime(500);
    expect(mockOscillator.start).toHaveBeenCalled();

    stopThinkingSound();
    expect(isThinkingSoundActive()).toBe(false);
    vi.useRealTimers();
  });
});
