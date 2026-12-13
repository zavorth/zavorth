// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { LAUNCHER_READY_FD_ENV, notifyLauncherWindowRevealed } from '../electron/linux-launcher-ready.js';

describe('notifyLauncherWindowRevealed', () => {
  it('is a no-op without the env var', () => {
    const io = { writeSync: vi.fn(), closeSync: vi.fn() };
    expect(notifyLauncherWindowRevealed({}, io)).toBe(false);
    expect(io.writeSync).not.toHaveBeenCalled();
  });

  it('writes one byte, closes the fd, and removes the env var', () => {
    const env: Record<string, string | undefined> = { [LAUNCHER_READY_FD_ENV]: '17' };
    const io = { writeSync: vi.fn(() => 1), closeSync: vi.fn() };

    expect(notifyLauncherWindowRevealed(env, io)).toBe(true);
    expect(io.writeSync).toHaveBeenCalledWith(17, 'r');
    expect(io.closeSync).toHaveBeenCalledWith(17);
    expect(env[LAUNCHER_READY_FD_ENV]).toBeUndefined();
  });

  it('second reveal never writes again', () => {
    const env: Record<string, string | undefined> = { [LAUNCHER_READY_FD_ENV]: '9' };
    const io = { writeSync: vi.fn(() => 1), closeSync: vi.fn() };
    notifyLauncherWindowRevealed(env, io);
    expect(notifyLauncherWindowRevealed(env, io)).toBe(false);
    expect(io.writeSync).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed fd values and swallows io failures', () => {
    const bad = { writeSync: vi.fn(), closeSync: vi.fn() };
    expect(notifyLauncherWindowRevealed({ [LAUNCHER_READY_FD_ENV]: 'abc' }, bad)).toBe(false);
    expect(notifyLauncherWindowRevealed({ [LAUNCHER_READY_FD_ENV]: '-1' }, bad)).toBe(false);

    const failing = {
      writeSync: vi.fn(() => {
        throw new Error('closed fd');
      }),
      closeSync: vi.fn(),
    };
    expect(notifyLauncherWindowRevealed({ [LAUNCHER_READY_FD_ENV]: '3' }, failing)).toBe(false);
  });
});
