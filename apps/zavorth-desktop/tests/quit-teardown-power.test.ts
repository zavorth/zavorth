// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createQuitTeardownCoordinator } from '../electron/quit-teardown.js';
import { createPowerActivityRefcount } from '../electron/power-activity.js';
import { createFirstRunSetupGate } from '../electron/first-run-setup-gate.js';
import {
  desktopBackendSpawnEnv,
  guestOnboardingEnabled,
  skipIntroEnabled,
} from '../electron/guest-onboarding.js';

describe('quit teardown coordinator', () => {
  it('runs tasks once and fires onDone', async () => {
    const onDone = vi.fn();
    const task = vi.fn();
    const coordinator = createQuitTeardownCoordinator([task], { onDone });
    const first = coordinator.begin();
    const second = coordinator.begin();
    expect(second).toBe(first);
    await first;
    expect(task).toHaveBeenCalledOnce();
    expect(onDone).toHaveBeenCalledOnce();
    expect(coordinator.settled).toBe(true);
  });

  it('proceeds on timeout instead of wedging forever', async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const coordinator = createQuitTeardownCoordinator(
      [() => new Promise<void>(() => undefined)],
      { timeoutMs: 100, onDone },
    );
    const pending = coordinator.begin();
    await vi.advanceTimersByTimeAsync(150);
    await pending;
    expect(onDone).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('logs task failures but still completes', async () => {
    const log = vi.fn();
    const coordinator = createQuitTeardownCoordinator(
      [
        () => {
          throw new Error('boom');
        },
      ],
      { log },
    );
    await coordinator.begin();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('task failed'));
  });
});

describe('power activity refcount', () => {
  it('fires sleep once while held, re-arms on resume', () => {
    const refcount = createPowerActivityRefcount();
    const onSleep = vi.fn();
    refcount.onSleep(onSleep);

    refcount.notifySleep();
    expect(onSleep).not.toHaveBeenCalled();

    const release = refcount.acquire('voice');
    expect(refcount.isActive).toBe(true);
    refcount.notifySleep();
    refcount.notifySleep();
    expect(onSleep).toHaveBeenCalledOnce();

    refcount.notifyResume();
    refcount.notifySleep();
    expect(onSleep).toHaveBeenCalledTimes(2);

    release();
    release();
    expect(refcount.isActive).toBe(false);
    refcount.notifySleep();
    expect(onSleep).toHaveBeenCalledTimes(2);
  });
});

describe('first-run setup gate', () => {
  it('does not gate a ready backend', async () => {
    const gate = createFirstRunSetupGate();
    await expect(gate.wait({ kind: 'ready' })).resolves.toBe('continue-local');
  });

  it('shares one waiter and settles on continue-local', async () => {
    const promptChoice = vi.fn();
    const gate = createFirstRunSetupGate({ promptChoice });
    const backend = { kind: 'bootstrap-needed' };
    const first = gate.wait(backend);
    const second = gate.wait(backend);
    expect(second).not.toBe(first); // async wrapper, same shared waiter inside
    expect(promptChoice).toHaveBeenCalledOnce();
    gate.continueLocal();
    await expect(first).resolves.toBe('continue-local');
    expect(gate.isLocalBootstrapConfirmed()).toBe(true);
  });

  it('abandon-for-remote resolves remote-applied and clears confirmation', async () => {
    const gate = createFirstRunSetupGate();
    const pending = gate.wait({ kind: 'bootstrap-needed' });
    expect(gate.abandonForRemoteApply()).toBe(true);
    await expect(pending).resolves.toBe('remote-applied');
    expect(gate.abandonForRemoteApply()).toBe(false);
  });
});

describe('guest onboarding decision', () => {
  it('reads env and argv, stamps explicit values last', () => {
    expect(guestOnboardingEnabled([], { ZAVORTH_GUEST_ONBOARDING: '1' })).toBe(true);
    expect(guestOnboardingEnabled(['--guest-onboarding'], {})).toBe(true);
    expect(guestOnboardingEnabled([], {})).toBe(false);
    expect(skipIntroEnabled([], { ZAVORTH_SKIP_INTRO: '1' })).toBe(true);
    expect(desktopBackendSpawnEnv({ ZAVORTH_GUEST_ONBOARDING: '1' }, false)).toEqual({
      ZAVORTH_GUEST_ONBOARDING: '0',
    });
    expect(desktopBackendSpawnEnv({}, true)).toEqual({ ZAVORTH_GUEST_ONBOARDING: '1' });
  });
});
