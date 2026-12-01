import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getHapticChannel,
  HAPTIC_INTENT_REGISTRY,
  isHapticsMuted,
  registerHapticChannel,
  setHapticsMuted,
  toggleHapticsMuted,
  triggerHaptic,
} from '../src/motion';
import { resetHapticsForTesting } from '../src/motion/haptics';

describe('Haptics Engine & Intent Registry', () => {
  beforeEach(() => {
    resetHapticsForTesting();
  });

  afterEach(() => {
    resetHapticsForTesting();
  });

  it('is enabled (unmuted) by default', () => {
    expect(isHapticsMuted()).toBe(false);
  });

  it('updates mute state via setHapticsMuted and toggleHapticsMuted', () => {
    expect(isHapticsMuted()).toBe(false);
    setHapticsMuted(true);
    expect(isHapticsMuted()).toBe(true);
    expect(toggleHapticsMuted()).toBe(false);
    expect(isHapticsMuted()).toBe(false);
  });

  it('declares all 12 tactile intents in the registry', () => {
    const intents = [
      'cancel',
      'close',
      'crisp',
      'error',
      'open',
      'selection',
      'streamDone',
      'streamStart',
      'submit',
      'success',
      'tap',
      'warning',
    ] as const;

    for (const intent of intents) {
      const pattern = HAPTIC_INTENT_REGISTRY[intent];
      expect(pattern).toBeDefined();
      expect(pattern.length).toBeGreaterThan(0);
      for (const pulse of pattern) {
        expect(pulse.duration).toBeGreaterThan(0);
      }
    }
  });

  it('safely handles dispatch when no channel is registered', () => {
    expect(getHapticChannel()).toBeNull();
    expect(() => triggerHaptic('selection')).not.toThrow();
  });

  it('dispatches pattern to registered channel when unmuted', () => {
    const mockChannel = vi.fn();
    registerHapticChannel(mockChannel);
    expect(getHapticChannel()).toBe(mockChannel);

    triggerHaptic('success');
    expect(mockChannel).toHaveBeenCalledTimes(1);
    expect(mockChannel).toHaveBeenCalledWith(HAPTIC_INTENT_REGISTRY.success, { intent: 'success' });
  });

  it('does not dispatch when haptics are muted', () => {
    const mockChannel = vi.fn();
    registerHapticChannel(mockChannel);
    setHapticsMuted(true);

    triggerHaptic('tap');
    expect(mockChannel).not.toHaveBeenCalled();
  });

  it('debounces consecutive selection triggers within 50ms', () => {
    const mockChannel = vi.fn();
    registerHapticChannel(mockChannel);

    const now = 1000;
    vi.spyOn(performance, 'now').mockReturnValue(now);

    triggerHaptic('selection');
    expect(mockChannel).toHaveBeenCalledTimes(1);

    // Immediate second trigger at now + 20ms (< 50ms)
    vi.spyOn(performance, 'now').mockReturnValue(now + 20);
    triggerHaptic('selection');
    expect(mockChannel).toHaveBeenCalledTimes(1);

    // Third trigger at now + 60ms (>= 50ms)
    vi.spyOn(performance, 'now').mockReturnValue(now + 60);
    triggerHaptic('selection');
    expect(mockChannel).toHaveBeenCalledTimes(2);

    vi.restoreAllMocks();
  });

  it('enforces maximum rate limit of 5 triggers per 1000ms window', () => {
    const mockChannel = vi.fn();
    registerHapticChannel(mockChannel);

    const now = 5000;
    vi.spyOn(performance, 'now').mockReturnValue(now);

    // Trigger 5 different intents in the same millisecond
    triggerHaptic('open');
    triggerHaptic('close');
    triggerHaptic('tap');
    triggerHaptic('crisp');
    triggerHaptic('submit');
    expect(mockChannel).toHaveBeenCalledTimes(5);

    // 6th trigger in the same window must be dropped
    triggerHaptic('warning');
    expect(mockChannel).toHaveBeenCalledTimes(5);

    // Advance beyond 1000ms window
    vi.spyOn(performance, 'now').mockReturnValue(now + 1050);
    triggerHaptic('warning');
    expect(mockChannel).toHaveBeenCalledTimes(6);

    vi.restoreAllMocks();
  });
});
