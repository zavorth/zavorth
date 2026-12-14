import { beforeEach, describe, expect, it } from 'vitest';
import {
  deriveUserPromptHistory,
  isBrowsingPromptHistory,
  promptHistoryBySessionStore,
  resetPromptHistory,
  resetPromptHistoryStoreForTests,
  stepPromptHistoryBack,
  stepPromptHistoryForward,
} from '../src/core/composer/promptHistoryStore';

const ALPHA = 'sess-alpha';
const BETA = 'sess-beta';
const RING = ['newest submission', 'middle submission', 'oldest submission'] as const;

beforeEach(() => {
  resetPromptHistoryStoreForTests();
});

describe('deriveUserPromptHistory', () => {
  it('keeps only non-empty user prompts, newest first', () => {
    const messages = [
      { role: 'user', content: '   ' },
      { role: 'assistant', content: 'acknowledgement' },
      { role: 'user', content: ' first question ' },
      { role: 'user', content: 'second question' },
    ];

    expect(deriveUserPromptHistory(messages, (message) => message.content)).toEqual([
      'second question',
      'first question',
    ]);
  });
});

describe('stepping backward', () => {
  it('returns null without a history ring or a session', () => {
    expect(stepPromptHistoryBack(ALPHA, 'draft', [])).toBeNull();
    expect(stepPromptHistoryBack(undefined, 'draft', RING)).toBeNull();
    expect(stepPromptHistoryBack('   ', 'draft', RING)).toBeNull();
  });

  it('snapshots the live draft and starts at the newest prompt', () => {
    expect(stepPromptHistoryBack(ALPHA, 'work in progress', RING)).toBe('newest submission');
    expect(promptHistoryBySessionStore.get()[ALPHA]).toEqual({
      cursor: 0,
      draftSnapshot: 'work in progress',
    });
    expect(isBrowsingPromptHistory(ALPHA)).toBe(true);
  });

  it('walks deeper until the oldest entry and stops there', () => {
    expect(stepPromptHistoryBack(ALPHA, '', RING)).toBe('newest submission');
    expect(stepPromptHistoryBack(ALPHA, '', RING)).toBe('middle submission');
    expect(stepPromptHistoryBack(ALPHA, '', RING)).toBe('oldest submission');
    expect(stepPromptHistoryBack(ALPHA, '', RING)).toBeNull();
    expect(promptHistoryBySessionStore.get()[ALPHA]?.cursor).toBe(2);
  });

  it('keeps the first draft snapshot across deeper steps', () => {
    stepPromptHistoryBack(ALPHA, 'original draft', RING);
    stepPromptHistoryBack(ALPHA, 'recalled text', RING);

    expect(promptHistoryBySessionStore.get()[ALPHA]?.draftSnapshot).toBe('original draft');
  });
});

describe('stepping forward', () => {
  it('returns null at the live draft and for a session that never browsed', () => {
    expect(stepPromptHistoryForward(ALPHA, RING)).toBeNull();
    expect(stepPromptHistoryForward(undefined, RING)).toBeNull();
  });

  it('steps toward the present without leaving history', () => {
    stepPromptHistoryBack(ALPHA, 'draft', RING);
    stepPromptHistoryBack(ALPHA, '', RING);

    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'newest submission',
      returnedToPresent: false,
    });
    expect(isBrowsingPromptHistory(ALPHA)).toBe(true);
  });

  it('restores the pre-browse draft past the newest entry and clears the snapshot', () => {
    stepPromptHistoryBack(ALPHA, 'restorable draft', RING);

    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'restorable draft',
      returnedToPresent: true,
    });
    expect(promptHistoryBySessionStore.get()[ALPHA]).toEqual({
      cursor: -1,
      draftSnapshot: '',
    });
    expect(isBrowsingPromptHistory(ALPHA)).toBe(false);
  });

  it('restores the draft when the ring vanished mid-browse', () => {
    stepPromptHistoryBack(ALPHA, 'surviving draft', RING);

    expect(stepPromptHistoryForward(ALPHA, [])).toEqual({
      text: 'surviving draft',
      returnedToPresent: true,
    });
    expect(isBrowsingPromptHistory(ALPHA)).toBe(false);
  });

  it('clamps a cursor left past a shrunken ring instead of reading out of bounds', () => {
    promptHistoryBySessionStore.set({
      [ALPHA]: { cursor: 7, draftSnapshot: 'typed draft' },
    });

    expect(stepPromptHistoryBack(ALPHA, '', RING)).toBeNull();
    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'middle submission',
      returnedToPresent: false,
    });
    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'newest submission',
      returnedToPresent: false,
    });
    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'typed draft',
      returnedToPresent: true,
    });
  });
});

describe('per-session ownership', () => {
  it('keeps independent cursors and drafts across sessions', () => {
    stepPromptHistoryBack(ALPHA, 'draft-alpha', RING);
    stepPromptHistoryBack(ALPHA, '', RING);
    stepPromptHistoryBack(BETA, 'draft-beta', RING);

    expect(promptHistoryBySessionStore.get()[ALPHA]).toEqual({
      cursor: 1,
      draftSnapshot: 'draft-alpha',
    });
    expect(promptHistoryBySessionStore.get()[BETA]).toEqual({
      cursor: 0,
      draftSnapshot: 'draft-beta',
    });
  });

  it('resumes a browse left by an earlier consumer, as after a remount', () => {
    stepPromptHistoryBack(ALPHA, 'mounted draft', RING);
    stepPromptHistoryBack(ALPHA, '', RING);

    // A fresh consumer holds no component-local cursor; the store is the state.
    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'newest submission',
      returnedToPresent: false,
    });
    expect(stepPromptHistoryForward(ALPHA, RING)).toEqual({
      text: 'mounted draft',
      returnedToPresent: true,
    });
  });
});

describe('resetPromptHistory', () => {
  it('returns one session to the live draft without touching another', () => {
    stepPromptHistoryBack(ALPHA, 'stale draft', RING);
    stepPromptHistoryBack(BETA, 'other draft', RING);

    resetPromptHistory(ALPHA);

    expect(promptHistoryBySessionStore.get()[ALPHA]).toEqual({
      cursor: -1,
      draftSnapshot: '',
    });
    expect(promptHistoryBySessionStore.get()[BETA]?.cursor).toBe(0);
    expect(isBrowsingPromptHistory(ALPHA)).toBe(false);
  });

  it('is a no-op for an absent or blank session', () => {
    resetPromptHistory('never-browsed');
    resetPromptHistory(undefined);
    resetPromptHistory('   ');

    expect(promptHistoryBySessionStore.get()).toEqual({});
  });
});
