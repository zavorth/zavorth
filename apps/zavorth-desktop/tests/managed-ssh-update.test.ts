// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  ManagedConnectionUpdateGate,
  buildPosixManagedUpdateLaunch,
  buildRemoteUpdateObservationCommand,
  markerIsClear,
  parseRemoteUpdateObservation,
  runManagedSshUpdate,
  validateCorrelationId,
  waitForManagedRemoteUpdate,
  type RemoteUpdateTarget,
} from '../electron/bridge/gateway/ManagedSshUpdate.js';

const CORRELATION = '123e4567-e89b-42d3-a456-426614174000';
let homeCounter = 0;

function targetWith(exec: RemoteUpdateTarget['ssh']['exec']): RemoteUpdateTarget {
  homeCounter += 1;
  return {
    ssh: { exec },
    platform: 'Linux',
    zavorthPath: '/home/u/.local/bin/zavorth',
    zavorthHome: '/home/u/.zavorth',
  };
}

describe('validateCorrelationId + launch builders', () => {
  it('rejects non-uuid correlations and normalizes case', () => {
    expect(() => validateCorrelationId('nope')).toThrow('correlation ID');
    expect(validateCorrelationId(CORRELATION.toUpperCase())).toBe(CORRELATION);
    expect(homeCounter).toBe(0);
  });

  it('posix launch carries correlation env and publishes the intent before running update', () => {
    const target = targetWith(vi.fn(async () => ''));
    const command = buildPosixManagedUpdateLaunch(target, CORRELATION);
    expect(command).toContain('ZAVORTH_UPDATE_CORRELATION_ID=');
    expect(command).toContain(CORRELATION);
    expect(command).toContain('update --yes');
    expect(command).toContain('MANAGED_UPDATE_STARTED');
    expect(command).toContain(`.update_launch_intent.${CORRELATION}`);
  });

  it('observation command embeds the correlated python probe', () => {
    const target = targetWith(vi.fn(async () => ''));
    const command = buildRemoteUpdateObservationCommand(target, CORRELATION);
    expect(command).toContain('python3 -c');
    expect(command).toContain(CORRELATION);
  });
});

describe('parseRemoteUpdateObservation', () => {
  it('parses a terminal receipt observation and clears the marker', () => {
    const raw = JSON.stringify({
      marker: 'dead',
      markerPid: 123,
      launchIntent: 'dead',
      exitCode: 0,
      receipt: { correlationId: CORRELATION, outcome: 'success', finishedAt: '2026-01-01T00:00:00Z' },
      coordinatorReady: null,
    });
    const observation = parseRemoteUpdateObservation(raw, CORRELATION);
    expect(observation.exitCode).toBe(0);
    expect(observation.receipt?.outcome).toBe('success');
    expect(markerIsClear(observation)).toBe(true);
  });

  it('rejects foreign receipts, malformed markers and bad terminal states', () => {
    expect(() =>
      parseRemoteUpdateObservation(
        JSON.stringify({ marker: 'absent', launchIntent: 'absent', exitCode: 0, receipt: { correlationId: 'other', outcome: 'success' }, coordinatorReady: null }),
        CORRELATION,
      ),
    ).toThrow('did not match');
    expect(() =>
      parseRemoteUpdateObservation(
        JSON.stringify({ marker: 'weird', launchIntent: 'absent', exitCode: null, receipt: null, coordinatorReady: null }),
        CORRELATION,
      ),
    ).toThrow('marker state');
    expect(() =>
      parseRemoteUpdateObservation(
        JSON.stringify({ marker: 'absent', launchIntent: 'absent', exitCode: 'malformed', receipt: null, coordinatorReady: null }),
        CORRELATION,
      ),
    ).toThrow('terminal status was malformed');
  });
});

describe('waitForManagedRemoteUpdate', () => {
  it('returns the proof once exit code and receipt both land with a clear marker', async () => {
    let calls = 0;
    const exec = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return JSON.stringify({ marker: 'live', markerPid: 55, launchIntent: 'present', exitCode: null, receipt: null, coordinatorReady: { correlationId: CORRELATION, pid: 55 } });
      }
      return JSON.stringify({
        marker: 'dead',
        markerPid: 55,
        launchIntent: 'dead',
        exitCode: 0,
        receipt: { correlationId: CORRELATION, outcome: 'success' },
        coordinatorReady: null,
      });
    });
    const target = targetWith(exec);
    const proof = await waitForManagedRemoteUpdate(target, CORRELATION, { pollMs: 1, timeoutMs: 5000 });
    expect(proof.exitCode).toBe(0);
    expect(proof.receipt.outcome).toBe('success');
  });
});

describe('ManagedConnectionUpdateGate', () => {
  it('claims once, blocks other dials, releases only for the owner correlation', () => {
    const gate = new ManagedConnectionUpdateGate();
    expect(gate.claim('conn-1', CORRELATION)).toBe(true);
    expect(gate.claim('conn-1', CORRELATION)).toBe(false);
    expect(() => gate.assertCanDial('conn-1')).toThrow('paused');
    expect(() => gate.assertCanDial('conn-1', CORRELATION)).not.toThrow();
    gate.release('conn-1', '999e4567-e89b-42d3-a456-426614174000');
    expect(gate.owner('conn-1')).toBe(CORRELATION);
    gate.release('conn-1', CORRELATION);
    expect(gate.owner('conn-1')).toBeNull();
  });

  it('honors a durable recovery owner over fresh claims', () => {
    const gate = new ManagedConnectionUpdateGate(() => CORRELATION);
    expect(gate.claim('conn-1', '999e4567-e89b-42d3-a456-426614174000')).toBe(false);
    expect(() => gate.assertCanMutate('conn-1')).toThrow('cannot be edited');
  });
});

describe('runManagedSshUpdate ordering', () => {
  it('preflights, drains, updates, waits clearance, closes, restores, releases gate', async () => {
    const order: string[] = [];
    const result = await runManagedSshUpdate({
      connectionId: 'conn-1',
      correlationId: CORRELATION,
      scopes: [{ key: 'k1', profile: 'main' }],
      preflightRemote: async () => {
        order.push('preflight');
      },
      drainScope: async () => {
        order.push('drain');
      },
      updateRemote: async () => {
        order.push('update');
        return { exitCode: 0, receipt: { correlationId: CORRELATION, outcome: 'success' } };
      },
      awaitRestoreClearance: async () => {
        order.push('clearance');
      },
      closeTransports: async () => {
        order.push('close');
      },
      restoreScope: async () => {
        order.push('restore');
      },
      releaseGate: () => {
        order.push('release');
      },
    });
    expect(order).toEqual(['preflight', 'drain', 'update', 'clearance', 'close', 'restore', 'release']);
    expect(result.ok).toBe(true);
    expect(result.outcome).toBe('updated');
  });

  it('never restores when clearance cannot be proven', async () => {
    const restoreScope = vi.fn(async () => undefined);
    const result = await runManagedSshUpdate({
      connectionId: 'conn-1',
      correlationId: CORRELATION,
      scopes: [{ key: 'k1', profile: 'main' }],
      preflightRemote: async () => undefined,
      drainScope: async () => undefined,
      updateRemote: async () => ({ exitCode: 0, receipt: { correlationId: CORRELATION, outcome: 'success' } }),
      awaitRestoreClearance: async () => {
        throw new Error('marker still live');
      },
      closeTransports: async () => undefined,
      restoreScope,
      releaseGate: () => undefined,
    });
    expect(restoreScope).not.toHaveBeenCalled();
    expect(result.restoreOk).toBe(false);
    expect(result.scopes[0]?.restored).toBe(false);
  });
});
