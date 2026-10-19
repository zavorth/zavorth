import { describe, expect, it } from '@jest/globals';
import {
  DelegationSseBridge,
} from '../../../../src/infrastructure/execution/streaming/DelegationSseBridge.js';
import type {
  DelegationStreamEvent,
} from '../../../../src/domain/execution/streaming/DelegationStreamEvent.js';

function eventOf(kind: DelegationStreamEvent['kind'], executionId: string): DelegationStreamEvent {
  const base = {
    executionId,
    agentId: 'agent-a',
    capabilityId: 'external:agent-a:tool.search',
    at: new Date(0).toISOString(),
  };
  if (kind === 'delegation.started') {
    return { kind, ...base, transportKind: 'cli', isolationKind: 'process-direct' };
  }
  if (kind === 'delegation.tick') {
    return { kind, ...base, outputBytes: 100, durationMs: 1_000, chunkBytes: 50, lastOutputAt: base.at, tail: 'line' };
  }
  if (kind === 'delegation.completed') {
    return { kind, ...base, outputBytes: 100, durationMs: 2_000, exitCode: 0 };
  }
  return { kind: 'delegation.failed', ...base, outputBytes: 100, durationMs: 2_000, reason: 'boom' };
}

describe('DelegationSseBridge (P7.d Workbench/PrismUI seam)', () => {
  it('publishes typed events with monotonic ids to live subscribers', () => {
    const bridge = new DelegationSseBridge();
    const received: Array<{ id: number; kind: string; data: string }> = [];
    bridge.subscribe((entry) => received.push(entry));

    bridge.publish(eventOf('delegation.started', 'exec-1'));
    bridge.publish(eventOf('delegation.completed', 'exec-1'));

    expect(received.length).toBe(2);
    expect(received[0].kind).toBe('delegation.started');
    expect(received[0].id).toBe(1);
    expect(received[1].id).toBe(2);
    expect(JSON.parse(received[1].data)).toMatchObject({ kind: 'delegation.completed' });
  });

  it('keeps a circular replay buffer of the last N events', () => {
    const bridge = new DelegationSseBridge({ bufferSize: 3 });
    for (let index = 1; index <= 5; index += 1) {
      bridge.publish(eventOf('delegation.tick', `exec-${index}`));
    }
    expect(bridge.snapshot().buffered).toBe(3);

    const replayed: string[] = [];
    bridge.subscribe((entry) => replayed.push(entry.data), 0);
    const ids = replayed.map((data) => JSON.parse(data).executionId);
    expect(ids).toEqual(['exec-3', 'exec-4', 'exec-5']); // oldest evicted first
  });

  it('a reconnecting client with Last-Event-ID receives exactly what it missed', () => {
    const bridge = new DelegationSseBridge();
    const live: Array<{ id: number; kind: string }> = [];
    let unsubscribe: (() => void) | null = null;

    bridge.publish(eventOf('delegation.started', 'exec-1')); // id 1
    unsubscribe = bridge.subscribe((entry) => live.push(entry));
    bridge.publish(eventOf('delegation.tick', 'exec-1')); // id 2 → live
    bridge.publish(eventOf('delegation.tick', 'exec-1')); // id 3 → live
    unsubscribe?.();

    // reconnect from id 2: receives only id 3 from the replay buffer
    const reconnected: number[] = [];
    bridge.subscribe((entry) => reconnected.push(entry.id), 2);
    expect(reconnected).toEqual([3]);
  });

  it('a throwing subscriber is dropped without breaking the others', () => {
    const bridge = new DelegationSseBridge();
    const healthy: string[] = [];
    bridge.subscribe(() => {
      throw new Error('dead connection');
    });
    bridge.subscribe((entry) => healthy.push(entry.kind));

    bridge.publish(eventOf('delegation.started', 'exec-1'));
    expect(healthy).toEqual(['delegation.started']);
    expect(bridge.snapshot().subscribers).toBe(1);
  });

  it('unsubscribe stops delivery', () => {
    const bridge = new DelegationSseBridge();
    const received: string[] = [];
    const unsubscribe = bridge.subscribe((entry) => received.push(entry.kind));
    unsubscribe();
    bridge.publish(eventOf('delegation.started', 'exec-1'));
    expect(received).toEqual([]);
  });

  it('formatEvent renders the house SSE wire format', () => {
    const bridge = new DelegationSseBridge();
    const payload = { id: 7, kind: 'delegation.tick', data: '{"kind":"delegation.tick"}' };
    const wire = bridge.formatEvent(payload);
    expect(wire).toBe('id: 7\nevent: delegation.tick\ndata: {"kind":"delegation.tick"}\n\n');
  });
});
