// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_SOUND_PRESETS,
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
  registerAudioObserver,
  resolveCompletionSoundPreset,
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

function setupMockAudioEnvironment() {
  const mockDestination = {};
  const mockGainNode = {
    gain: {
      value: 1,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
    },
    connect: vi.fn(),
  };
  const mockOscillator = {
    type: 'sine',
    frequency: {
      value: 440,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    detune: { value: 0, setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const mockFilter = {
    type: 'lowpass',
    frequency: {
      value: 600,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
      setTargetAtTime: vi.fn(),
    },
    Q: { value: 0.4, setValueAtTime: vi.fn() },
    connect: vi.fn(),
  };

  const mockBuffer = {
    getChannelData: vi.fn().mockReturnValue(new Float32Array(2000)),
  };
  const mockBufferSource = {
    buffer: null,
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const mockConvolver = {
    buffer: null,
    connect: vi.fn(),
  };

  class MockAudioContext {
    public state = 'running';
    public currentTime = 10;
    public sampleRate = 44100;
    public destination = mockDestination;
    public createGain = vi.fn().mockReturnValue(mockGainNode);
    public createOscillator = vi.fn().mockReturnValue(mockOscillator);
    public createBiquadFilter = vi.fn().mockReturnValue(mockFilter);
    public createBuffer = vi.fn().mockReturnValue(mockBuffer);
    public createBufferSource = vi.fn().mockReturnValue(mockBufferSource);
    public createConvolver = vi.fn().mockReturnValue(mockConvolver);
    public resume = vi.fn().mockResolvedValue(undefined);
    public close = vi.fn().mockResolvedValue(undefined);
  }

  vi.stubGlobal('AudioContext', MockAudioContext);
  return { mockGainNode, mockOscillator, mockFilter };
}

describe('WebAudio Synthesized Cues', () => {
  let mocks: ReturnType<typeof setupMockAudioEnvironment>;

  beforeEach(() => {
    resetAudioContextForTesting();
    mocks = setupMockAudioEnvironment();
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
    expect(mocks.mockOscillator.start).toHaveBeenCalled();
    expect(mocks.mockOscillator.stop).toHaveBeenCalled();

    playWakeSound();
    expect(mocks.mockOscillator.start).toHaveBeenCalled();

    playCompletionSound();
    expect(mocks.mockOscillator.start).toHaveBeenCalled();

    playLatch();
    playResolve();
    playSwell();

    const pad = startPad();
    pad.setLevel(0.5);
    pad.stop();
    expect(mocks.mockFilter.frequency.setTargetAtTime).toHaveBeenCalled();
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
    expect(mocks.mockOscillator.start).toHaveBeenCalled();

    stopThinkingSound();
    expect(isThinkingSoundActive()).toBe(false);
    vi.useRealTimers();
  });
});

describe('Completion Sound Bank (All 14 Presets Table Test)', () => {
  beforeEach(() => {
    resetAudioContextForTesting();
    setupMockAudioEnvironment();
  });

  afterEach(() => {
    resetAudioContextForTesting();
    vi.unstubAllGlobals();
  });

  it('registers exactly 14 distinct curated presets with unique IDs and names', () => {
    expect(COMPLETION_SOUND_PRESETS).toHaveLength(14);
    const ids = new Set(COMPLETION_SOUND_PRESETS.map((p) => p.id));
    const names = new Set(COMPLETION_SOUND_PRESETS.map((p) => p.name));
    expect(ids.size).toBe(14);
    expect(names.size).toBe(14);
    for (let id = 1; id <= 14; id += 1) {
      expect(ids.has(id)).toBe(true);
    }
  });

  const presetTable = COMPLETION_SOUND_PRESETS.map((p) => [
    p.id,
    p.name,
    p.voiceCount,
    p.engineTypes.join('+'),
  ] as const);

  it.each(presetTable)(
    'Preset #%i (%s) delivers distinct synthesis signature [%i voices, engines: %s]',
    (presetId, name, voiceCount, engines) => {
      setAudioMuted(false);
      const preset = resolveCompletionSoundPreset(presetId);
      expect(preset.id).toBe(presetId);
      expect(preset.name).toBe(name);
      expect(preset.voiceCount).toBe(voiceCount);
      expect(preset.voiceCount).toBeGreaterThanOrEqual(2);
      expect(preset.engineTypes.length).toBeGreaterThanOrEqual(1);

      const observer = vi.fn();
      const unregister = registerAudioObserver(observer);

      playCompletionSound(presetId);

      expect(observer).toHaveBeenCalledWith(
        expect.objectContaining({
          cue: 'completion',
          params: expect.objectContaining({
            presetId,
            name,
            voices: voiceCount,
            engines,
          }),
        })
      );

      unregister();
    }
  );
});
