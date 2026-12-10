import { describe, expect, it } from 'vitest';
import { nextTip, type TipRotationState } from '@/lib/tips/rotation';

const ORDER = ['a', 'b', 'c', 'd'];

function state(partial: Partial<TipRotationState> = {}): TipRotationState {
  return { lastShownId: null, retired: [], seen: [], ...partial };
}

describe('nextTip', () => {
  it('starts at the head of the catalog on a fresh lap', () => {
    expect(nextTip(ORDER, ORDER, state())).toBe('a');
  });

  it('continues after the last tip shown instead of restarting the lap', () => {
    expect(nextTip(ORDER, ORDER, state({ lastShownId: 'b' }))).toBe('c');
  });

  it('wraps around the end of the catalog', () => {
    expect(nextTip(ORDER, ORDER, state({ lastShownId: 'd' }))).toBe('a');
  });

  it('skips tips whose anchor is not on screen, without retiring them', () => {
    expect(nextTip(ORDER, ['c', 'd'], state({ lastShownId: 'a' }))).toBe('c');
  });

  it('treats seen and retired tips as spent', () => {
    expect(nextTip(ORDER, ORDER, state({ retired: ['a'], seen: ['b'] }))).toBe('c');
  });

  it('reports nothing when the lap has no unspent tip on screen', () => {
    expect(nextTip(ORDER, ['a'], state({ seen: ['a'] }))).toBeNull();
  });

  it('does not spin forever when the last tip is gone from the order', () => {
    expect(nextTip(ORDER, ORDER, state({ lastShownId: 'missing' }))).toBe('a');
  });
});
