import { describe, expect, it } from 'vitest';
import { normalizeCorrelation } from './dashboard-correlation';

describe('dashboard correlation', () => {
  it('normalizes direct and nested correlation fields', () => {
    expect(normalizeCorrelation({ id: 'event-1', session_id: 'session-1', correlation: { runId: 'run-1', traceId: 'trace-1' } })).toEqual({
      eventId: 'event-1', sessionId: 'session-1', runId: 'run-1', traceId: 'trace-1', receiptId: '', parentId: '',
    });
  });
});
