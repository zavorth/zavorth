import { describe, expect, it } from 'vitest';
import {
  formatTurnDuration,
  groupMessagesIntoTurns,
  turnDurationMs,
  turnExcerpt,
  type TurnMessage,
} from '../src/thread/messageTurns';

function message(partial: Partial<TurnMessage> & { id: string }): TurnMessage {
  return { role: 'assistant', content: '', ...partial };
}

describe('groupMessagesIntoTurns', () => {
  it('starts a new turn at every user message', () => {
    const turns = groupMessagesIntoTurns([
      message({ id: 'u1', role: 'user', content: 'first' }),
      message({ id: 'a1', role: 'assistant', content: 'answer' }),
      message({ id: 'u2', role: 'user', content: 'second' }),
    ]);
    expect(turns.map((turn) => turn.id)).toEqual(['u1', 'u2']);
    expect(turns[0].messages.map((item) => item.id)).toEqual(['u1', 'a1']);
    expect(turns[0].userText).toBe('first');
  });

  it('keeps leading non-user messages in their own turn', () => {
    const turns = groupMessagesIntoTurns([
      message({ id: 's1', role: 'system', content: 'notice' }),
      message({ id: 'u1', role: 'user', content: 'hi' }),
    ]);
    expect(turns).toHaveLength(2);
    expect(turns[0].userText).toBeNull();
  });

  it('counts tools and errors from real result text', () => {
    const turns = groupMessagesIntoTurns([
      message({ id: 'u1', role: 'user', content: 'go' }),
      message({ id: 't1', role: 'tool', content: 'ok' }),
      message({ id: 't2', role: 'tool', content: 'Task failed' }),
    ]);
    expect(turns[0].toolCount).toBe(2);
    expect(turns[0].errorCount).toBe(1);
  });

  it('returns null duration without timestamps', () => {
    const turns = groupMessagesIntoTurns([message({ id: 'u1', role: 'user', content: 'hi' })]);
    expect(turnDurationMs(turns[0])).toBeNull();
    expect(formatTurnDuration(null)).toBeNull();
  });

  it('measures duration across timestamped messages', () => {
    const turns = groupMessagesIntoTurns([
      message({ id: 'u1', role: 'user', content: 'hi', at: '2026-01-01T00:00:00.000Z' }),
      message({ id: 'a1', role: 'assistant', content: 'done', at: '2026-01-01T00:02:30.000Z' }),
    ]);
    expect(turnDurationMs(turns[0])).toBe(150_000);
    expect(formatTurnDuration(150_000)).toBe('2m');
  });
});

describe('formatTurnDuration', () => {
  it('hides trivial durations instead of inventing precision', () => {
    expect(formatTurnDuration(0)).toBeNull();
    expect(formatTurnDuration(4_999)).toBeNull();
  });

  it('formats seconds, minutes, and hours', () => {
    expect(formatTurnDuration(45_000)).toBe('45s');
    expect(formatTurnDuration(3_600_000)).toBe('1h');
    expect(formatTurnDuration(3_900_000)).toBe('1h 5m');
  });
});

describe('turnExcerpt', () => {
  it('truncates long prompts without inventing text', () => {
    const turns = groupMessagesIntoTurns([message({ id: 'u1', role: 'user', content: `word ${'x'.repeat(200)}` })]);
    const excerpt = turnExcerpt(turns[0], 20);
    expect(excerpt.length).toBeLessThanOrEqual(20);
    expect(excerpt.startsWith('word')).toBe(true);
  });

  it('returns empty without user text', () => {
    const turns = groupMessagesIntoTurns([message({ id: 's1', role: 'system', content: 'hi' })]);
    expect(turnExcerpt(turns[0])).toBe('');
  });
});
