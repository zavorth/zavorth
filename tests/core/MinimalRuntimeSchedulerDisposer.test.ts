import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MinimalRuntimeEventBus } from '../../src/shared/runtime/core/MinimalRuntimeEventBus.js';
import { MinimalRuntimeScheduler } from '../../src/shared/runtime/core/MinimalRuntimeScheduler.js';
import type { MinimalRuntimeProfile } from '../../src/shared/runtime/core/MinimalRuntimeProfileRegistry.js';
import { MinimalRuntimeKernel } from '../../src/shared/runtime/core/MinimalRuntimeKernel.js';

const PROFILE: MinimalRuntimeProfile = {
  id: 'test-profile',
  label: 'Test profile',
  pollingMode: 'idle',
  maintenanceMode: 'off',
  budgetProfile: {
    maxMemoryMb: 256,
    maxCpuPercent: 50,
  },
} as unknown as MinimalRuntimeProfile;

describe('MinimalRuntimeScheduler disposers (kernel scope root)', () => {
  it('register returns a disposer that unregisters the task and detaches its event triggers', async () => {
    const eventBus = new MinimalRuntimeEventBus();
    const scheduler = new MinimalRuntimeScheduler(PROFILE, eventBus);
    const runs: string[] = [];

    const dispose = scheduler.register({
      id: 'probe-task',
      label: 'Probe',
      mode: 'event',
      enabled: true,
      eventTypes: ['probe.event'],
      run: () => {
        runs.push('ran');
      },
    });

    expect(scheduler.snapshot().taskCount).toBe(1);
    await eventBus.emit('probe.event', { type: 'probe.event' });
    expect(runs).toEqual(['ran']);

    dispose();
    expect(scheduler.snapshot().taskCount).toBe(0);
    await eventBus.emit('probe.event', { type: 'probe.event' });
    expect(runs).toEqual(['ran']);
  });

  it('kernel stop drains kernel-owned scheduler tasks in the scope-root teardown', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-kernel-scope-'));
    try {
      const kernel = new MinimalRuntimeKernel({
        projectRoot: path.resolve(__dirname, '..', '..', '..'),
        dataDir,
        registerSignalHandlers: false,
      });

      const before = kernel.snapshot().scheduler.taskCount;
      expect(before).toBeGreaterThan(0);

      await kernel.start();
      await kernel.stop('test');

      const after = kernel.snapshot().scheduler.taskCount;
      expect(after).toBe(0);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
