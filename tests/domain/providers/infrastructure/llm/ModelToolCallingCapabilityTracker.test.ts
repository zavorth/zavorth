import { ModelToolCallingCapabilityTracker } from '../../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';

describe('ModelToolCallingCapabilityTracker', () => {
  beforeEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
    delete process.env.ZAVORTH_TOOL_CALLING_MODE;
    delete process.env.ZAVORTH_CAPABILITY_STATE_FILE;
  });

  afterEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
  });

  const recordNative = (
    tracker: ModelToolCallingCapabilityTracker,
    provider: string,
    model: string,
    times = 3,
  ): void => {
    for (let i = 0; i < times; i += 1) {
      tracker.record({ providerName: provider, modelName: model, hadNativeToolCalls: true, hadEmulatedToolCalls: false });
    }
  };

  const recordEmulated = (
    tracker: ModelToolCallingCapabilityTracker,
    provider: string,
    model: string,
    times = 3,
  ): void => {
    for (let i = 0; i < times; i += 1) {
      tracker.record({ providerName: provider, modelName: model, hadNativeToolCalls: false, hadEmulatedToolCalls: true });
    }
  };

  it('classifies a model as native only after the minimum sample count', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'openai', 'gpt-test', 2);
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('unknown');
    recordNative(tracker, 'openai', 'gpt-test', 1);
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('native');
    expect(tracker.shouldInjectEmulationPrompt('openai', 'gpt-test')).toBe(false);
  });

  it('classifies a model as emulated after enough emulated observations', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordEmulated(tracker, 'custom', 'tiny-model');
    expect(tracker.getTrack('custom', 'tiny-model')).toBe('emulated');
    expect(tracker.shouldInjectEmulationPrompt('custom', 'tiny-model')).toBe(true);
  });

  it('returns unknown before any observation or after plain-only responses', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('unknown');
    tracker.record({ providerName: 'openai', modelName: 'gpt-test', hadNativeToolCalls: false, hadEmulatedToolCalls: false });
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('unknown');
  });

  it('shares learned behavior across providers for the canonical model name', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'nvidia', 'nvidia/Nemotron-3-Super-120B-A12B');
    // Same canonical model via a different provider and naming variant reuses the base evidence.
    expect(tracker.getTrack('tokenrouter', 'NVIDIA/nemotron-3-super-120b-a12b')).toBe('native');
    expect(tracker.getTrack('openrouter', 'nemotron-3-super-120b-a12b')).toBe('native');
  });

  it('keeps providers isolated when their behavior diverges', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'openai', 'gpt-test');
    // A proxy strips native tool calling: contradictory observations build
    // the provider overlay without corrupting the shared base track.
    recordEmulated(tracker, 'proxy-x', 'gpt-test', 2);
    expect(tracker.getTrack('proxy-x', 'gpt-test')).toBe('emulated');
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('native');
    expect(tracker.getTrack('other-provider', 'gpt-test')).toBe('native');
  });

  it('tracks models independently per canonical model', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'provider-a', 'm1');
    recordEmulated(tracker, 'provider-b', 'm2');
    expect(tracker.getTrack('provider-a', 'm1')).toBe('native');
    expect(tracker.getTrack('provider-b', 'm2')).toBe('emulated');
  });

  it('resolves mixed evidence toward the dominant signal with confidence', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'p', 'm', 2);
    recordEmulated(tracker, 'p', 'm', 1);
    expect(tracker.getTrack('p', 'm')).toBe('native');
    const evidence = tracker.getEvidence('p', 'm');
    expect(evidence?.confidence).toBeGreaterThan(0.5);
    expect(evidence?.dialect).toBeNull();
  });

  it('carries the last observed emulated dialect signature', () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    for (let i = 0; i < 3; i += 1) {
      tracker.record({
        providerName: 'p',
        modelName: 'm',
        hadNativeToolCalls: false,
        hadEmulatedToolCalls: true,
        dialect: 'inline-json',
      });
    }
    expect(tracker.getEvidence('p', 'm')?.dialect).toBe('inline-json');
    expect(tracker.getEvidence('p', 'm')?.providerOverlay).toBe(false);
  });

  it('honors a forced mode from the environment', () => {
    process.env.ZAVORTH_TOOL_CALLING_MODE = 'emulated';
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    recordNative(tracker, 'openai', 'gpt-test');
    expect(tracker.getTrack('openai', 'gpt-test')).toBe('emulated');
  });
});
