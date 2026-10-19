import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  MessagingDelegationDebouncer,
  type DelegationMessageDigest,
} from '../../../../src/infrastructure/execution/streaming/MessagingDelegationDebouncer.js';
import type {
  DelegationStreamEvent,
} from '../../../../src/domain/execution/streaming/DelegationStreamEvent.js';

const routing = { channel: 'telegram', chatId: 'chat-42' };

function eventOf(kind: DelegationStreamEvent['kind'], overrides: Record<string, unknown> = {}): DelegationStreamEvent {
  const base = {
    executionId: 'exec-1',
    agentId: 'agent-a',
    capabilityId: 'external:agent-a:tool.search',
    at: new Date(0).toISOString(),
  };
  if (kind === 'delegation.started') {
    return { kind, ...base, transportKind: 'cli', isolationKind: 'process-direct', ...overrides } as DelegationStreamEvent;
  }
  if (kind === 'delegation.tick') {
    return {
      kind,
      ...base,
      outputBytes: 1_000,
      durationMs: 2_000,
      chunkBytes: 250,
      lastOutputAt: base.at,
      tail: 'building 7/20',
      ...overrides,
    } as DelegationStreamEvent;
  }
  if (kind === 'delegation.completed') {
    return { kind, ...base, outputBytes: 4_000, durationMs: 8_000, exitCode: 0, ...overrides } as DelegationStreamEvent;
  }
  return { kind: 'delegation.failed', ...base, outputBytes: 100, durationMs: 1_000, reason: 'invoke exploded', ...overrides } as DelegationStreamEvent;
}

describe('MessagingDelegationDebouncer (P7.d rate-limit shield)', () => {
  let digests: DelegationMessageDigest[];
  let debouncer: MessagingDelegationDebouncer;

  beforeEach(() => {
    jest.useFakeTimers();
    digests = [];
    debouncer = new MessagingDelegationDebouncer({
      windowMs: 4_000,
      dispatch: (digest) => digests.push(digest),
    });
  });

  afterEach(() => {
    debouncer.flushAll();
    jest.useRealTimers();
  });

  it('aggregates a burst of ticks into ONE digest per window', () => {
    debouncer.offer(eventOf('delegation.started'), routing);
    debouncer.offer(eventOf('delegation.tick', { tail: 'step 1' }), routing);
    debouncer.offer(eventOf('delegation.tick', { tail: 'step 2' }), routing);
    debouncer.offer(eventOf('delegation.tick', { tail: 'step 3' }), routing);
    expect(digests.length).toBe(0); // window still open

    jest.advanceTimersByTime(4_000);
    expect(digests.length).toBe(1);
    expect(digests[0].channel).toBe('telegram');
    expect(digests[0].chatId).toBe('chat-42');
    expect(digests[0].strategy).toBe('edit');
    expect(digests[0].isFirstDigest).toBe(true);
    expect(digests[0].messageKey).toBe('delegation:exec-1');
    expect(digests[0].text).toContain('step 3'); // the LATEST tail
  });

  it('terminal completion flushes IMMEDIATELY with the outcome', () => {
    debouncer.offer(eventOf('delegation.started'), routing);
    debouncer.offer(eventOf('delegation.tick'), routing);
    debouncer.offer(eventOf('delegation.completed'), routing);
    expect(digests.length).toBe(1);
    expect(digests[0].text).toContain('✓');
    expect(digests[0].text).toContain('finished in 8s (4000B)');
    expect(debouncer.pendingKeys()).toEqual([]); // stream closed
  });

  it('terminal failure flushes immediately with the reason', () => {
    debouncer.offer(eventOf('delegation.started'), routing);
    debouncer.offer(eventOf('delegation.failed'), routing);
    expect(digests.length).toBe(1);
    expect(digests[0].text).toContain('✗');
    expect(digests[0].text).toContain('invoke exploded');
  });

  it('identical consecutive digests are dropped — no rate-limit burn', () => {
    debouncer.offer(eventOf('delegation.started'), routing);
    jest.advanceTimersByTime(4_000); // digest 1: started line
    expect(digests.length).toBe(1);

    // a second started event with identical content would produce the same
    // digest text; the window closes with no change to report
    debouncer.offer(eventOf('delegation.started'), routing);
    jest.advanceTimersByTime(4_000);
    expect(digests.length).toBe(1); // dropped: nothing changed
  });

  it('events without channel attribution are ignored', () => {
    debouncer.offer(eventOf('delegation.started'), { channel: '', chatId: '' });
    debouncer.offer(eventOf('delegation.tick'), { channel: 'telegram', chatId: '' });
    jest.advanceTimersByTime(10_000);
    expect(digests.length).toBe(0);
    expect(debouncer.pendingKeys()).toEqual([]);
  });

  it('activity for an untracked delegation is ignored (no fabrication)', () => {
    debouncer.offer(eventOf('delegation.tick'), routing);
    jest.advanceTimersByTime(10_000);
    expect(digests.length).toBe(0);
  });

  it('the window clamps to the 3s..5s band regardless of configuration', () => {
    const fast = new MessagingDelegationDebouncer({
      windowMs: 100, // below the band -> clamped to 3000
      dispatch: (digest) => digests.push(digest),
    });
    fast.offer(eventOf('delegation.started'), routing);
    jest.advanceTimersByTime(1_000);
    expect(digests.length).toBe(0); // not yet — 1000ms < 3000ms floor
    jest.advanceTimersByTime(2_000);
    expect(digests.length).toBe(1); // 3000ms reached
    fast.flushAll();
  });
});
