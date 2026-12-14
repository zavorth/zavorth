import { afterEach, describe, expect, it } from 'vitest';
import {
  THREAD_SCROLL_MEMORY_LIMIT,
  clearThreadScrollPosition,
  getThreadScrollPosition,
  saveThreadScrollPosition,
  threadScrollDistanceFromBottom,
  threadScrollStateFromMetrics,
  threadScrollStorageKey,
  threadScrollTargetTop,
} from '../src/core/session/threadScroll.js';

const KEY = threadScrollStorageKey({ mode: 'live-gateway', profileName: ' Work ' });

afterEach(() => {
  localStorage.clear();
});

describe('thread scroll metrics', () => {
  it('measures distance from the bottom edge and clamps overscroll', () => {
    expect(
      threadScrollDistanceFromBottom({ clientHeight: 100, scrollHeight: 300, scrollTop: 150 }),
    ).toBe(50);
    expect(
      threadScrollDistanceFromBottom({ clientHeight: 100, scrollHeight: 300, scrollTop: 250 }),
    ).toBe(0);
  });

  it('classifies sticky bottom separately from a reading offset', () => {
    expect(
      threadScrollStateFromMetrics({ clientHeight: 100, scrollHeight: 300, scrollTop: 192 }),
    ).toEqual({ kind: 'bottom' });
    expect(
      threadScrollStateFromMetrics({ clientHeight: 100, scrollHeight: 300, scrollTop: 180 }),
    ).toEqual({ kind: 'offset', fromBottom: 20 });
  });

  it('re-applies a state at a new content height', () => {
    expect(threadScrollTargetTop({ kind: 'bottom' }, { clientHeight: 100, scrollHeight: 500 })).toBe(
      400,
    );
    expect(
      threadScrollTargetTop({ kind: 'offset', fromBottom: 20 }, { clientHeight: 100, scrollHeight: 500 }),
    ).toBe(380);
    expect(
      threadScrollTargetTop({ kind: 'offset', fromBottom: 999 }, { clientHeight: 100, scrollHeight: 500 }),
    ).toBe(0);
  });
});

describe('thread scroll persistence', () => {
  it('declares mode and profile in the key so profiles never collide', () => {
    expect(KEY).toBe('zavorth.chat.thread_scroll.v1.live-gateway.Work');
    expect(threadScrollStorageKey({ mode: 'live-gateway', profileName: 'other' })).not.toBe(KEY);
    expect(threadScrollStorageKey({ mode: 'live-gateway', profileName: '   ' })).toContain('.default');
  });

  it('round-trips positions per session and clears one without touching siblings', () => {
    saveThreadScrollPosition('a', { kind: 'offset', fromBottom: 42 }, KEY);
    saveThreadScrollPosition('b', { kind: 'bottom' }, KEY);

    expect(getThreadScrollPosition('a', KEY)).toEqual({ kind: 'offset', fromBottom: 42 });
    clearThreadScrollPosition('a', KEY);
    expect(getThreadScrollPosition('a', KEY)).toBeUndefined();
    expect(getThreadScrollPosition('b', KEY)).toEqual({ kind: 'bottom' });
  });

  it('ignores corrupt payloads and invalid entries instead of crashing the transcript', () => {
    localStorage.setItem(KEY, '{nope');
    expect(getThreadScrollPosition('a', KEY)).toBeUndefined();

    localStorage.setItem(
      KEY,
      JSON.stringify({
        a: { kind: 'offset', fromBottom: -1 },
        b: { kind: 'offset', fromBottom: 5 },
        c: 'not-a-state',
      }),
    );
    expect(getThreadScrollPosition('a', KEY)).toBeUndefined();
    expect(getThreadScrollPosition('b', KEY)).toEqual({ kind: 'offset', fromBottom: 5 });
    expect(getThreadScrollPosition('c', KEY)).toBeUndefined();
  });

  it('bounds the map with LRU eviction', () => {
    for (let index = 0; index <= THREAD_SCROLL_MEMORY_LIMIT; index += 1) {
      saveThreadScrollPosition(`s-${index}`, { kind: 'bottom' }, KEY);
    }
    expect(getThreadScrollPosition('s-0', KEY)).toBeUndefined();
    expect(getThreadScrollPosition(`s-${THREAD_SCROLL_MEMORY_LIMIT}`, KEY)).toEqual({
      kind: 'bottom',
    });
  });

  it('refreshes recency when a stored session is saved again', () => {
    saveThreadScrollPosition('old', { kind: 'bottom' }, KEY);
    for (let index = 0; index < THREAD_SCROLL_MEMORY_LIMIT - 1; index += 1) {
      saveThreadScrollPosition(`filler-${index}`, { kind: 'bottom' }, KEY);
    }

    saveThreadScrollPosition('old', { kind: 'offset', fromBottom: 10 }, KEY);
    saveThreadScrollPosition('new', { kind: 'bottom' }, KEY);

    expect(getThreadScrollPosition('old', KEY)).toEqual({ kind: 'offset', fromBottom: 10 });
    expect(getThreadScrollPosition('filler-0', KEY)).toBeUndefined();
  });

  it('does nothing when there is no session id', () => {
    saveThreadScrollPosition('', { kind: 'bottom' }, KEY);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
