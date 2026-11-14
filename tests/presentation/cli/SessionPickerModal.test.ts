import { describe, expect, it } from '@jest/globals';
import { SessionPickerModal } from '../../../src/presentation/cli/presentation/SessionPickerModal.js';
import type { SessionRecord } from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'ses-cost',
    title: 'Cost session',
    directory: 'C:/workspace',
    model: 'test-model',
    variant: 'medium',
    cost: 0,
    costStatus: 'complete',
    unpricedTurns: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
    todos: [],
    messagesCount: 0,
    timeCreated: '2026-11-14T00:00:00.000Z',
    timeUpdated: '2026-11-14T00:00:00.000Z',
    ...overrides,
  };
}

describe('SessionPickerModal cost presentation', () => {
  it('shows a complete zero-cost session as a known zero', () => {
    const display = SessionPickerModal.formatSessionCost(session(), 'en');

    expect(display).toBe('$0.00');
  });

  it('does not present a partial zero as a known $0.00 total', () => {
    const display = SessionPickerModal.formatSessionCost(
      session({ costStatus: 'partial', unpricedTurns: 2 }),
      'en',
    );

    expect(display).not.toContain('$0.00');
    expect(display).toContain('≥ $0');
    expect(display).toContain('2 unpriced turn(s)');
  });

  it('marks a partial total as a known lower bound', () => {
    const display = SessionPickerModal.formatSessionCost(
      session({ cost: 0.25, costStatus: 'partial', unpricedTurns: 1 }),
      'en',
    );

    expect(display).toContain('≥ $0.25');
    expect(display).toContain('1 unpriced turn(s)');
  });

  it('reports an unknown total as unavailable', () => {
    const display = SessionPickerModal.formatSessionCost(
      session({ costStatus: 'unknown' }),
      'en',
    );

    expect(display).toBe('cost unavailable');
    expect(display).not.toContain('$');
  });
});
