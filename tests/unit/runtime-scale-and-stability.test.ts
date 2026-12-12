import { describe, it, expect } from '@jest/globals';
import { computeNativeTextDiff } from '../../src/domain/workspace/application/NativeGitDiffService.js';
import { shapeToolResultToFit } from '../../src/shared/runtime/agent/tools/ToolResultFitShaper.js';
import { StreamingPersistenceThrottler } from '../../src/domain/execution/application/services/StreamingPersistenceThrottler.js';
import {
  NonBlockingTurnSlotCoordinator,
  resolveRuntimeResourceProfile,
} from '../../src/domain/execution/application/services/RuntimeSlotAndProfileGuard.js';

describe('Etapa 6: Runtime Scale, Native Diff, Result-Fit & Non-Blocking Slots', () => {
  it('computes unified diffs off the event loop via native git diff --no-index', async () => {
    const res = await computeNativeTextDiff('alpha\nbeta\ngamma\n', 'alpha\nbeta-updated\ngamma\n');
    expect(res.ok).toBe(true);
    expect(res.patch).toContain('-beta');
    expect(res.patch).toContain('+beta-updated');
    expect(res.truncated).toBe(false);
  });

  it('shapes oversized JSON array tool results preserving summary, head, and tail', () => {
    const bigArray = Array.from({ length: 60 }, (_, idx) => ({
      id: idx + 1,
      subject: `Inbox message #${idx + 1} with detailed body content for shaping test`,
    }));
    const shaped = shapeToolResultToFit(JSON.stringify(bigArray), {
      maxChars: 1500,
      headItems: 3,
      tailItems: 2,
    });
    expect(shaped.shaped).toBe(true);
    expect(shaped.strategy).toBe('json-array-summary');
    expect(shaped.finalChars).toBeLessThanOrEqual(1500);
    expect(shaped.text).toContain('"totalItems": 60');
    expect(shaped.text).toContain('"omittedItems": 55');
  });

  it('coalesces high-frequency streaming writes and flushes immediately on completion', async () => {
    const persisted: string[] = [];
    const throttler = new StreamingPersistenceThrottler<string>({
      intervalMs: 1000,
      onFlush: (_key, state) => {
        persisted.push(state);
      },
    });

    throttler.enqueue('turn-1', 'H');
    throttler.enqueue('turn-1', 'He');
    throttler.enqueue('turn-1', 'Hello');
    throttler.enqueue('turn-1', 'Hello world!');

    expect(persisted).toHaveLength(0);
    expect(throttler.getPendingCount()).toBe(1);

    await throttler.flushAll();
    expect(persisted).toEqual(['Hello world!']);
    expect(throttler.getFlushCount()).toBe(1);
    expect(throttler.getPendingCount()).toBe(0);
  });

  it('releases execution slots during human approval, queues live steering, and detects <= 8 GB RAM profile', () => {
    const coordinator = new NonBlockingTurnSlotCoordinator(1);
    expect(coordinator.acquireSlot('sess-a')).toBe(true);
    expect(coordinator.acquireSlot('sess-b')).toBe(false);

    // Waiting for approval frees the slot so sess-b can run without blocking
    expect(coordinator.releaseWhileAwaitingApproval('sess-a')).toBe(true);
    expect(coordinator.acquireSlot('sess-b')).toBe(true);

    // User can still send steering instructions while sess-a awaits approval
    expect(coordinator.queueSteeringMessage('sess-a', 'Use read-only mode please')).toBe(true);

    coordinator.releaseSlot('sess-b');
    const resumed = coordinator.reacquireAfterApproval('sess-a');
    expect(resumed.acquired).toBe(true);
    expect(resumed.steeringMessages).toEqual(['Use read-only mode please']);

    const lowRam = resolveRuntimeResourceProfile(8 * 1024 ** 3);
    expect(lowRam.tier).toBe('low-ram');
    expect(lowRam.lazyChromium).toBe(true);
    expect(lowRam.maxConcurrentSubagents).toBe(2);
    expect(lowRam.streamFlushIntervalMs).toBe(1500);
  });
});
