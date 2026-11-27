// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const { playTickMock } = vi.hoisted(() => ({ playTickMock: vi.fn() }));

vi.mock('@zavorth/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@zavorth/ui')>();
  return {
    ...actual,
    playTick: playTickMock,
    setHapticsMuted: vi.fn(),
    registerHapticChannel: vi.fn(),
    getAudioContext: vi.fn(),
  };
});

import {
  HAPTICS_MUTED_STORAGE_KEY,
  hapticsMutedStore,
  physicalHapticChannel,
  setDesktopHapticsMuted,
} from '../src/core/motion/HapticsBus';
import {
  KNOWN_SETTINGS,
  setActiveProfileId,
  writeScopedSetting,
} from '../src/core/settings/ScopedSettingsStore';

const vibrateMock = vi.fn(() => true);
Object.defineProperty(navigator, 'vibrate', {
  configurable: true,
  value: vibrateMock,
});

describe('desktop physical haptic preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useRealTimers();
    setActiveProfileId('default');
    hapticsMutedStore.set(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the real sound and vibration settings independently', () => {
    setDesktopHapticsMuted(false);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, false);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true);

    physicalHapticChannel([{ duration: 25, intensity: 0.3, delay: 0 }]);

    expect(playTickMock).not.toHaveBeenCalled();
    expect(vibrateMock).toHaveBeenCalledExactlyOnceWith(25);

    vi.clearAllMocks();
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, false);

    physicalHapticChannel([{ duration: 30, intensity: 0.7, delay: 0 }]);

    expect(playTickMock).toHaveBeenCalledTimes(1);
    expect(vibrateMock).not.toHaveBeenCalled();
  });

  it('lets the active profile override global channel preferences', () => {
    setDesktopHapticsMuted(false);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, false, { scope: 'profile' });
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, false, { scope: 'profile' });

    physicalHapticChannel([{ duration: 20, intensity: 0.5, delay: 0 }]);

    expect(playTickMock).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();

    setActiveProfileId('other');
    physicalHapticChannel([{ duration: 20, intensity: 0.5, delay: 0 }]);

    expect(playTickMock).toHaveBeenCalledTimes(1);
    expect(vibrateMock).toHaveBeenCalledExactlyOnceWith(20);
  });

  it('restores canonical and legacy values when the legacy half of a master-mute write fails', () => {
    setDesktopHapticsMuted(false);
    const setItem = Storage.prototype.setItem;
    let legacyWriteAttempted = false;
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === HAPTICS_MUTED_STORAGE_KEY && !legacyWriteAttempted) {
        legacyWriteAttempted = true;
        throw new Error('Legacy storage unavailable.');
      }
      setItem.call(this, key, value);
    });

    try {
      expect(() => setDesktopHapticsMuted(true)).toThrow('Legacy storage unavailable.');
      expect(hapticsMutedStore.get()).toBe(false);
      expect(localStorage.getItem('zavorth.settings.haptics.muted')).toBe('false');
      expect(localStorage.getItem(HAPTICS_MUTED_STORAGE_KEY)).toBe('false');
    } finally {
      storage.mockRestore();
    }
  });

  it('blocks immediate and already-scheduled pulses while master mute is active', () => {
    vi.useFakeTimers();
    setDesktopHapticsMuted(false);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true);

    setDesktopHapticsMuted(true);
    physicalHapticChannel([{ duration: 15, intensity: 0.5, delay: 0 }]);

    expect(playTickMock).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();

    setDesktopHapticsMuted(false);
    physicalHapticChannel([{ duration: 15, intensity: 0.5, delay: 40 }]);
    setDesktopHapticsMuted(true);
    vi.advanceTimersByTime(40);

    expect(playTickMock).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();
  });
});
