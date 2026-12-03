// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeWakeIndicatorState,
  selectWakeIndicatorDisplay,
  wakeIndicatorWindowBounds,
} from '../electron/surfaces/wake-indicator';
import {
  activateWakeIndicator,
  clearWakeIndicator,
  syncWakeIndicatorWithVoice,
} from '../src/app/wake-indicator/wake-indicator-state';

describe('Wake Indicator legacy transfer', () => {
  beforeEach(() => {
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: vi.fn(),
      ipcSend: vi.fn(),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
      findInPage: vi.fn(),
      findNext: vi.fn(),
      findPrevious: vi.fn(),
      stopFindInPage: vi.fn(),
      onFoundInPage: vi.fn(() => () => {}),
      requestMicrophoneAccess: vi.fn(),
      wakeIndicator: {
        getState: vi.fn().mockResolvedValue('hidden'),
        setState: vi.fn(),
        onState: vi.fn(() => () => {}),
      },
    } as unknown as Window['zavorthDesktop'];
    clearWakeIndicator();
  });

  it('sanitizes wake indicator states and selects centered top display bounds', () => {
    expect(normalizeWakeIndicatorState('detected')).toBe('detected');
    expect(normalizeWakeIndicatorState('capturing')).toBe('capturing');
    expect(normalizeWakeIndicatorState('bogus')).toBe('hidden');

    const external = { bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, internal: false };
    const internal = { bounds: { x: 0, y: 0, width: 1512, height: 982 }, internal: true };
    expect(selectWakeIndicatorDisplay([external, internal], external)).toBe(internal);
    expect(wakeIndicatorWindowBounds(internal)).toEqual({
      width: 176,
      height: 52,
      x: 668,
      y: 0,
    });
  });

  it('pushes detected -> capturing -> hidden state transitions to preload bridge', () => {
    activateWakeIndicator();
    expect(window.zavorthDesktop?.wakeIndicator?.setState).toHaveBeenLastCalledWith('detected');

    expect(syncWakeIndicatorWithVoice(true, 'listening')).toBe(true);
    expect(window.zavorthDesktop?.wakeIndicator?.setState).toHaveBeenLastCalledWith('capturing');

    expect(syncWakeIndicatorWithVoice(false, 'idle')).toBe(true);
    expect(window.zavorthDesktop?.wakeIndicator?.setState).toHaveBeenLastCalledWith('hidden');
  });
});
