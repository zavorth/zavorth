import { afterEach, describe, expect, it } from 'vitest';
import {
  $agentReactionsByRow,
  applyAuthorReaction,
  applyIncomingAgentReaction,
  applyPersistedReactions,
  clearAgentReactions,
  persistedRowId,
  reactionRequestParams,
  readMessageReactResult,
  toggleUserReaction,
} from '../src/core/conversation/reactions.js';

afterEach(() => {
  clearAgentReactions();
});

describe('local tapbacks', () => {
  it('retracts on the same glyph and replaces on a different one', () => {
    expect(toggleUserReaction(undefined, '👍')).toBe('👍');
    expect(toggleUserReaction('👍', '👍')).toBeNull();
    expect(toggleUserReaction('👍', '❤️')).toBe('❤️');
  });

  it('keeps one reaction per author and retracts without dropping the other', () => {
    const withAgent = applyAuthorReaction(
      [{ emoji: '❤️', author: 'agent' }],
      '👍',
      'user',
    );
    expect(withAgent).toEqual([
      { emoji: '❤️', author: 'agent' },
      { emoji: '👍', author: 'user' },
    ]);

    expect(applyAuthorReaction(withAgent, null, 'user')).toEqual([
      { emoji: '❤️', author: 'agent' },
    ]);
  });
});

describe('agent reactions', () => {
  it('replaces the agent reaction for a row instead of stacking', () => {
    applyIncomingAgentReaction('42', '👍');
    applyIncomingAgentReaction('42', '🚀');
    expect($agentReactionsByRow.get()['42']).toEqual([
      { emoji: '🚀', author: 'agent' },
    ]);
  });

  it('ignores empty row ids and empty emoji', () => {
    applyIncomingAgentReaction('', '👍');
    applyIncomingAgentReaction('42', '   ');
    expect($agentReactionsByRow.get()).toEqual({});
  });

  it('clears one row without touching its sibling', () => {
    applyIncomingAgentReaction('1', '👍');
    applyIncomingAgentReaction('2', '❤️');
    clearAgentReactions('1');
    expect(Object.keys($agentReactionsByRow.get())).toEqual(['2']);
  });
});

describe('adopting the persisted reaction list', () => {
  it('splits the user half from the agent half', () => {
    const { userEmoji } = applyPersistedReactions(7, [
      { emoji: '👍', author: 'user' },
      { emoji: '🚀', author: 'agent' },
    ]);

    expect(userEmoji).toBe('👍');
    expect($agentReactionsByRow.get()['7']).toEqual([
      { emoji: '🚀', author: 'agent' },
    ]);
  });

  it('drops the agent list when the backend retracts it', () => {
    applyPersistedReactions(7, [{ emoji: '🚀', author: 'agent' }]);
    const { userEmoji } = applyPersistedReactions(7, [{ emoji: '👍', author: 'user' }]);
    expect(userEmoji).toBe('👍');
    expect($agentReactionsByRow.get()['7']).toBeUndefined();
  });
});

describe('message.react wire params', () => {
  it('addresses the durable row when known, newest role otherwise', () => {
    expect(
      reactionRequestParams({ sessionId: 's1', rowId: 12, emoji: '👍' }),
    ).toEqual({ session_id: 's1', row_id: 12, emoji: '👍', author: 'user' });

    expect(
      reactionRequestParams({
        sessionId: 's1',
        newestRole: 'assistant',
        emoji: null,
        author: 'user',
      }),
    ).toEqual({
      session_id: 's1',
      newest_role: 'assistant',
      emoji: null,
      author: 'user',
    });
  });

  it('parses only persisted numeric ids', () => {
    expect(persistedRowId('42')).toBe(42);
    expect(persistedRowId('row-42')).toBeNull();
    expect(persistedRowId('0')).toBeNull();
    expect(persistedRowId('-3')).toBeNull();
  });
});

describe('message.react response', () => {
  it('normalizes a valid payload', () => {
    expect(
      readMessageReactResult({ row_id: 9, reactions: [{ emoji: '❤️', author: 'user' }] }),
    ).toEqual({ rowId: 9, reactions: [{ emoji: '❤️', author: 'user' }] });
  });

  it('tolerates a malformed payload instead of throwing', () => {
    expect(readMessageReactResult(null)).toEqual({ rowId: null, reactions: [] });
    expect(readMessageReactResult({ row_id: '9', reactions: 'nope' })).toEqual({
      rowId: null,
      reactions: [],
    });
  });
});
