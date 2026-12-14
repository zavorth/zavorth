// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  markerPath,
  readLiveUpdateMarker,
  updateHandoffConflict,
  writeUpdateMarker,
} from '../electron/updater/update-marker.js';
import { updateGateReason, waitForUpdateClearance } from '../electron/updater/update-gate.js';

const tempDirs: string[] = [];

function tempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-marker-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const aliveKill = () => true;
const deadKill = () => {
  throw Object.assign(new Error('no such process'), { code: 'ESRCH' });
};

describe('update marker', () => {
  it('round-trips a live marker', () => {
    const home = tempHome();
    writeUpdateMarker(home, 4242, { kill: aliveKill, now: () => 1_700_000_000_000 });
    const marker = readLiveUpdateMarker(home, { kill: aliveKill, now: () => 1_700_000_005_000 });
    expect(marker).toEqual({ pid: 4242, ageMs: 5_000 });
  });

  it('returns null and deletes a dead-pid marker', () => {
    const home = tempHome();
    writeUpdateMarker(home, 99, { kill: aliveKill, now: () => 1_700_000_000_000 });
    expect(readLiveUpdateMarker(home, { kill: deadKill })).toBeNull();
    expect(fs.existsSync(markerPath(home))).toBe(false);
  });

  it('returns null past the age ceiling even with a live pid', () => {
    const home = tempHome();
    writeUpdateMarker(home, 99, { kill: aliveKill, now: () => 1_700_000_000_000 });
    const stale = readLiveUpdateMarker(home, {
      kill: aliveKill,
      now: () => 1_700_000_000_000 + 21 * 60 * 1000,
    });
    expect(stale).toBeNull();
  });

  it('preserves the original timestamp across hand-offs', () => {
    const home = tempHome();
    writeUpdateMarker(home, 111, { kill: aliveKill, now: () => 1_700_000_000_000 });
    writeUpdateMarker(home, 222, { kill: aliveKill, now: () => 1_700_000_060_000 });
    const marker = readLiveUpdateMarker(home, { kill: aliveKill, now: () => 1_700_000_060_000 });
    expect(marker?.pid).toBe(222);
    expect(marker?.ageMs).toBe(60_000);
  });

  it('reports a conflict only while a foreign owner is live', () => {
    const home = tempHome();
    expect(updateHandoffConflict(home, { kill: aliveKill })).toBeNull();
    writeUpdateMarker(home, 777, { kill: aliveKill, now: () => 1_700_000_000_000 });
    const conflict = updateHandoffConflict(home, {
      kill: aliveKill,
      now: () => 1_700_000_000_000 + 95_000,
    });
    expect(conflict?.pid).toBe(777);
    expect(conflict?.message).toContain('1m 35s');
    expect(updateHandoffConflict(home, { kill: deadKill })).toBeNull();
  });
});

describe('update gate', () => {
  it('prefers the marker reason over in-flight', () => {
    expect(
      updateGateReason({ hasLiveMarker: () => true, isUpdateInFlight: () => true }),
    ).toBe('marker');
    expect(
      updateGateReason({ hasLiveMarker: () => false, isUpdateInFlight: () => true }),
    ).toBe('update-in-flight');
    expect(
      updateGateReason({ hasLiveMarker: () => false, isUpdateInFlight: () => false }),
    ).toBeNull();
  });

  it('returns clear immediately when open', async () => {
    await expect(
      waitForUpdateClearance(
        { hasLiveMarker: () => false, isUpdateInFlight: () => false },
        { timeoutMs: 1000, pollMs: 10 },
      ),
    ).resolves.toBe('clear');
  });

  it('returns finished when the gate opens during the wait', async () => {
    let live = true;
    const ticks: string[] = [];
    const outcome = await waitForUpdateClearance(
      { hasLiveMarker: () => live, isUpdateInFlight: () => false },
      {
        timeoutMs: 1000,
        pollMs: 5,
        sleep: async () => {
          live = false;
        },
        onWaitTick: (reason) => {
          ticks.push(reason);
        },
      },
    );
    expect(outcome).toBe('finished');
    expect(ticks).toEqual(['marker']);
  });

  it('returns timeout (proceed anyway) when the gate stays closed', async () => {
    let clock = 0;
    const outcome = await waitForUpdateClearance(
      { hasLiveMarker: () => true, isUpdateInFlight: () => false },
      {
        timeoutMs: 100,
        pollMs: 10,
        now: () => clock,
        sleep: async () => {
          clock += 10;
        },
      },
    );
    expect(outcome).toBe('timeout');
  });

  it('returns cancelled when aborted while parked', async () => {
    const controller = new AbortController();
    const outcome = await waitForUpdateClearance(
      { hasLiveMarker: () => true, isUpdateInFlight: () => false },
      {
        timeoutMs: 5000,
        pollMs: 5,
        signal: controller.signal,
        onWaitTick: () => {
          controller.abort();
        },
      },
    );
    expect(outcome).toBe('cancelled');
  });
});
