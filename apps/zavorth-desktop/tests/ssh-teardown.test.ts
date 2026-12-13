// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSshTeardownTracker } from '../electron/bridge/gateway/SshTeardown.js';

describe('SshTeardownSessionTracker', () => {
  it('tracks pending operations and reports pending state', async () => {
    const tracker = createSshTeardownTracker();
    let release: (() => void) | null = null;
    const operation = tracker.track({ close: vi.fn(async () => undefined) }, async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    expect(tracker.hasPending()).toBe(true);
    // Let the teardown body start so its release handle exists.
    await new Promise((resolve) => setTimeout(resolve, 0));
    release?.();
    await operation;
    expect(tracker.hasPending()).toBe(false);
  });

  it('finish waits grace, then force-cleanups and closes each distinct transport once', async () => {
    const tracker = createSshTeardownTracker();
    const closeA = vi.fn(async () => undefined);
    const closeB = vi.fn(async () => undefined);
    void tracker.track({ close: closeA }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    void tracker.track({ close: closeB }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const forceCleanup = vi.fn(async () => undefined);

    const startedAt = Date.now();
    await tracker.finish([], forceCleanup, 20, 20);
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    expect(forceCleanup).toHaveBeenCalledTimes(1);
    expect(closeA).toHaveBeenCalledTimes(1);
    expect(closeB).toHaveBeenCalledTimes(1);
  });

  it('finish resolves promptly when teardowns settle inside grace', async () => {
    const tracker = createSshTeardownTracker();
    const close = vi.fn(async () => undefined);
    await tracker.track({ close }, async () => undefined);
    await tracker.finish([], vi.fn(async () => undefined), 100, 100);
    expect(close).not.toHaveBeenCalled();
  });
});
