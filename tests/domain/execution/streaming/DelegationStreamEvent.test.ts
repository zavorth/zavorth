import { describe, expect, it } from '@jest/globals';
import {
  parseDelegationStreamEvent,
} from '../../../../src/domain/execution/streaming/DelegationStreamEvent.js';

const startedEvent = {
  kind: 'delegation.started',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(1_000_000).toISOString(),
  transportKind: 'cli',
  isolationKind: 'process-direct',
};

const tickEvent = {
  kind: 'delegation.tick',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(1_050_000).toISOString(),
  outputBytes: 120,
  durationMs: 50_000,
  chunkBytes: 40,
  lastOutputAt: new Date(1_050_000).toISOString(),
  tail: 'running tests 3/9',
};

describe('DelegationStreamEvent (P7.d canonical streaming contract)', () => {
  it('parses a valid started event', () => {
    const parsed = parseDelegationStreamEvent(startedEvent);
    expect(parsed.kind).toBe('delegation.started');
  });

  it('parses a valid tick event with physical metrics', () => {
    const parsed = parseDelegationStreamEvent(tickEvent);
    expect(parsed.kind).toBe('delegation.tick');
    if (parsed.kind === 'delegation.tick') {
      expect(parsed.outputBytes).toBe(120);
      expect(parsed.tail).toBe('running tests 3/9');
    }
  });

  it('rejects unknown event kinds fail-closed', () => {
    expect(() => parseDelegationStreamEvent({ ...startedEvent, kind: 'delegation.exploded' })).toThrow();
  });

  it('rejects unknown keys fail-closed', () => {
    expect(() => parseDelegationStreamEvent({ ...startedEvent, sneakyExtra: true })).toThrow();
  });

  it('rejects a tick without physical metrics', () => {
    const { outputBytes, ...broken } = tickEvent;
    expect(() => parseDelegationStreamEvent(broken)).toThrow();
  });

  it('rejects a poisoned __proto__ key fail-closed', () => {
    const poisoned = JSON.parse('{"kind":"delegation.started","executionId":"e","agentId":"a","capabilityId":"c","at":"2026-01-01T00:00:00.000Z"}');
    Object.defineProperty(poisoned, '__proto__', { value: { admin: true }, enumerable: true });
    expect(() => parseDelegationStreamEvent(poisoned)).toThrow(/__proto__/);
  });
});
