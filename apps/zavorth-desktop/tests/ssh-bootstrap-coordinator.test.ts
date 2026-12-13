// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  createBootstrapCoordinator,
  sshConfigFingerprint,
  type SshBootstrapLease,
} from '../electron/bridge/gateway/SshBootstrapCoordinator.js';

const config = {
  host: 'box.example.com',
  user: 'alice',
  port: 22,
  keyPath: '',
  remoteZavorthPath: '',
  remoteProfile: '',
  effectiveConfigFingerprint: '',
};

describe('sshConfigFingerprint', () => {
  it('is stable for equal configs and sensitive to each field', () => {
    const a = sshConfigFingerprint('scope-1', config);
    expect(a).toBe(sshConfigFingerprint('scope-1', { ...config }));
    expect(a).not.toBe(sshConfigFingerprint('scope-2', config));
    expect(a).not.toBe(sshConfigFingerprint('scope-1', { ...config, port: 2222 }));
    expect(a).not.toBe(sshConfigFingerprint('scope-1', { ...config, effectiveConfigFingerprint: 'e1' }));
  });
});

describe('createBootstrapCoordinator', () => {
  it('reuses the in-flight run for the same scope and fingerprint', async () => {
    const coordinator = createBootstrapCoordinator();
    const run = vi.fn(async () => 'ready');
    const first = coordinator.start('scope', 'fp-1', run);
    const second = coordinator.start('scope', 'fp-1', run);
    expect(second).toBe(first);
    await expect(first).resolves.toBe('ready');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('supersedes a changed fingerprint: old lease abort is observed', async () => {
    const coordinator = createBootstrapCoordinator();
    let releaseFirst: (() => void) | null = null;
    const first = coordinator.start('scope', 'fp-1', async (lease: SshBootstrapLease) => {
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      lease.assertCurrent();
      return 'old';
    });
    const second = coordinator.start('scope', 'fp-2', async () => 'new');
    releaseFirst?.();
    await expect(first).rejects.toMatchObject({ kind: 'superseded' });
    await expect(second).resolves.toBe('new');
  });

  it('cancelAndWait runs force cleanups, settles entries, then afterCancel', async () => {
    const coordinator = createBootstrapCoordinator();
    const order: string[] = [];
    const pending = coordinator.start('scope', 'fp', async (lease) => {
      lease.onForceCleanup(async () => {
        order.push('cleanup');
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
      order.push('run-end');
      return 'done';
    });
    // Let the run start (register its force cleanup) before cancelling.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await coordinator.cancelAndWait('scope', async () => {
      order.push('after-cancel');
    });
    await pending.catch(() => undefined);
    expect(order).toEqual(['cleanup', 'run-end', 'after-cancel']);
  });

  it('shutdown is terminal: later starts reject as superseded', async () => {
    const coordinator = createBootstrapCoordinator();
    coordinator.shutdown();
    await expect(coordinator.start('scope', 'fp', async () => 'never')).rejects.toMatchObject({
      kind: 'superseded',
    });
  });
});
