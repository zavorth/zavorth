// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { applyDesktopUpdate } from '../electron/updater/update-apply.js';
import { readLiveUpdateMarker } from '../electron/updater/update-marker.js';
import type { UpdaterChild } from '../electron/updater/updater-process.js';

class FakeChild extends EventEmitter implements UpdaterChild {
  unref = vi.fn();
  constructor(readonly pid = 5151) {
    super();
  }
}

const tempDirs: string[] = [];
function tempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-apply-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('applyDesktopUpdate', () => {
  it('is unavailable in development builds', async () => {
    await expect(
      applyDesktopUpdate({ zavorthHome: tempHome(), isPackaged: false }),
    ).resolves.toMatchObject({ status: 'unavailable' });
  });

  it('is unavailable when no updater exists on this install', async () => {
    const home = tempHome();
    const result = await applyDesktopUpdate({
      zavorthHome: home,
      isPackaged: true,
      isWindows: false,
      fileExists: () => false,
    });
    expect(result.status).toBe('unavailable');
    expect(result.message).toContain('zavorth update');
  });

  it('hands off to the staged binary, pre-writes the marker, and toggles in-flight', async () => {
    const home = tempHome();
    const child = new FakeChild(6001);
    const spawnUpdater = vi.fn(() => child);
    const states: boolean[] = [];
    const result = await applyDesktopUpdate({
      zavorthHome: home,
      isPackaged: true,
      isWindows: true,
      fileExists: (candidate) =>
        candidate.includes('venv') || candidate.includes('zavorth-setup.exe'),
      stagedMtimeMs: () => Date.UTC(2027, 0, 1),
      settleMs: 5,
      spawnUpdater,
      onInFlightChange: (value) => states.push(value),
    });
    expect(result).toEqual({ status: 'handed-off', handoffKind: 'staged-binary' });
    expect(spawnUpdater).toHaveBeenCalledWith(
      path.join(home, 'zavorth-setup.exe'),
      ['--update'],
      expect.objectContaining({ detached: true }),
    );
    // Pre-written marker names the spawned updater while it is alive.
    expect(readLiveUpdateMarker(home, { kill: () => true })?.pid).toBe(6001);
    expect(states).toEqual([true, false]);
  });

  it('does not pre-write the marker for a pre-epoch staged binary', async () => {
    const home = tempHome();
    const result = await applyDesktopUpdate({
      zavorthHome: home,
      isPackaged: true,
      isWindows: true,
      fileExists: (candidate) =>
        candidate.includes('venv') || candidate.includes('zavorth-setup.exe'),
      stagedMtimeMs: () => Date.UTC(2020, 0, 1),
      settleMs: 5,
      spawnUpdater: () => new FakeChild(6002),
    });
    expect(result.status).toBe('handed-off');
    expect(fs.existsSync(path.join(home, '.zavorth-update-in-progress'))).toBe(false);
  });

  it('restarts gateways and keeps running when the hand-off fails observation', async () => {
    const home = tempHome();
    const stopGateways = vi.fn(() => true);
    const startGateways = vi.fn(() => true);
    const result = await applyDesktopUpdate({
      zavorthHome: home,
      isPackaged: true,
      isWindows: true,
      zavorthCliPath: path.join(home, 'zavorth.exe'),
      fileExists: (candidate) =>
        candidate.includes('venv') || candidate.includes('zavorth-setup.exe'),
      stagedMtimeMs: () => Date.UTC(2027, 0, 1),
      spawnUpdater: () => new FakeChild(6003),
      observeHandoff: async () => ({ ok: false, message: 'updater exited 3 before the settle window elapsed' }),
      stopGateways,
      startGateways,
    });
    expect(result.status).toBe('failed');
    expect(result.message).toContain("couldn't start");
    expect(stopGateways).toHaveBeenCalledOnce();
    expect(startGateways).toHaveBeenCalledOnce();
  });

  it('stops/resumes gateways around a successful hand-off', async () => {
    const home = tempHome();
    const stopGateways = vi.fn(() => true);
    const startGateways = vi.fn(() => true);
    const result = await applyDesktopUpdate({
      zavorthHome: home,
      isPackaged: true,
      isWindows: true,
      zavorthCliPath: path.join(home, 'zavorth.exe'),
      fileExists: (candidate) =>
        candidate.includes('venv') || candidate.includes('zavorth-setup.exe'),
      stagedMtimeMs: () => Date.UTC(2027, 0, 1),
      spawnUpdater: () => new FakeChild(6004),
      observeHandoff: async () => ({ ok: true }),
      stopGateways,
      startGateways,
    });
    expect(result.status).toBe('handed-off');
    expect(stopGateways).toHaveBeenCalledOnce();
    expect(startGateways).not.toHaveBeenCalled();
  });
});
