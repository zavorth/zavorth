import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  DelegationStreamCoordinator,
} from '../../../../src/domain/execution/streaming/DelegationStreamCoordinator.js';
import type {
  DelegationStreamEvent,
} from '../../../../src/domain/execution/streaming/DelegationStreamEvent.js';

describe('DelegationStreamCoordinator (P7.d streaming motor)', () => {
  let events: DelegationStreamEvent[];
  let currentMs: number;
  let coordinator: DelegationStreamCoordinator;

  const startInput = {
    executionId: 'exec-1',
    agentId: 'agent-a',
    capabilityId: 'external:agent-a:tool.search',
    transportKind: 'cli',
    isolationKind: 'process-direct',
  };

  beforeEach(() => {
    jest.useFakeTimers();
    events = [];
    currentMs = 1_000_000;
    coordinator = new DelegationStreamCoordinator({
      sink: (event) => events.push(event),
      now: () => new Date(currentMs),
      tickThrottleMs: 500,
      heartbeatMs: 10_000,
    });
  });

  afterEach(() => {
    coordinator.dispose();
    jest.useRealTimers();
  });

  it('emits delegation.started with the declared transport and isolation', () => {
    coordinator.startDelegation(startInput);
    expect(events.length).toBe(1);
    expect(events[0].kind).toBe('delegation.started');
    if (events[0].kind === 'delegation.started') {
      expect(events[0].agentId).toBe('agent-a');
      expect(events[0].transportKind).toBe('cli');
      expect(events[0].isolationKind).toBe('process-direct');
    }
  });

  it('throttles ticks but never loses byte accounting', () => {
    coordinator.startDelegation(startInput);
    coordinator.recordActivity('agent-a', 10, 'line one');
    expect(events.filter((event) => event.kind === 'delegation.tick').length).toBe(1);

    currentMs += 100; // inside the 500ms throttle window
    coordinator.recordActivity('agent-a', 20, 'line two');
    expect(events.filter((event) => event.kind === 'delegation.tick').length).toBe(1);

    currentMs += 500; // window elapsed
    coordinator.recordActivity('agent-a', 30, 'line three');
    const ticks = events.filter((event) => event.kind === 'delegation.tick');
    expect(ticks.length).toBe(2);
    const lastTick = ticks[ticks.length - 1];
    if (lastTick.kind === 'delegation.tick') {
      expect(lastTick.outputBytes).toBe(60); // 10 + 20 + 30 accumulated
      expect(lastTick.chunkBytes).toBe(30);
      expect(lastTick.tail).toBe('line three');
    }
  });

  it('emits heartbeats on cadence reporting physical silence', () => {
    coordinator.startDelegation(startInput);
    coordinator.recordActivity('agent-a', 5, 'only line');
    currentMs += 5_000;
    jest.advanceTimersByTime(10_000); // first heartbeat tick
    currentMs += 5_000;
    jest.advanceTimersByTime(10_000); // second heartbeat tick

    const heartbeats = events.filter((event) => event.kind === 'delegation.heartbeat');
    expect(heartbeats.length).toBe(2);
    const second = heartbeats[1];
    if (second.kind === 'delegation.heartbeat') {
      expect(second.silentMs).toBe(10_000); // no activity since the last chunk
      expect(second.outputBytes).toBe(5);
    }
  });

  it('completes a stream, clears its state and is idempotent afterwards', () => {
    coordinator.startDelegation(startInput);
    coordinator.recordActivity('agent-a', 42, 'final line');
    currentMs += 2_000;
    expect(coordinator.completeDelegation('agent-a', { exitCode: 0 })).toBe(true);

    const completed = events.filter((event) => event.kind === 'delegation.completed');
    expect(completed.length).toBe(1);
    if (completed[0].kind === 'delegation.completed') {
      expect(completed[0].outputBytes).toBe(42);
      expect(completed[0].durationMs).toBe(2_000);
      expect(completed[0].exitCode).toBe(0);
    }
    expect(coordinator.completeDelegation('agent-a')).toBe(false);
    expect(coordinator.streamOf('agent-a')).toBeNull();
  });

  it('fails a stream with an explicit reason', () => {
    coordinator.startDelegation(startInput);
    expect(coordinator.failDelegation('agent-a', 'gateway invoke exploded')).toBe(true);
    const failed = events.filter((event) => event.kind === 'delegation.failed');
    expect(failed.length).toBe(1);
    if (failed[0].kind === 'delegation.failed') {
      expect(failed[0].reason).toBe('gateway invoke exploded');
    }
  });

  it('ignores activity for unknown streams — never fabricates a stream', () => {
    coordinator.recordActivity('ghost-agent', 10, 'ghost line');
    expect(events.length).toBe(0);
  });

  it('a sink failure never kills the delegation (fail-soft telemetry)', () => {
    const throwing = new DelegationStreamCoordinator({
      sink: () => {
        throw new Error('sink exploded');
      },
      now: () => new Date(currentMs),
      heartbeatMs: 0,
    });
    expect(() => throwing.startDelegation(startInput)).not.toThrow();
    throwing.dispose();
  });

  it('starting a new delegation for the same agent replaces the old stream', () => {
    coordinator.startDelegation(startInput);
    const oldStream = coordinator.streamOf('agent-a');
    coordinator.startDelegation({ ...startInput, executionId: 'exec-2' });
    expect(coordinator.streamOf('agent-a')?.executionId).toBe('exec-2');
    expect(oldStream?.executionId).toBe('exec-1');
  });
});
