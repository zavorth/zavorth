import { describe, expect, it, vi, afterEach } from 'vitest';
import { calmScrollBehavior, prefersReducedMotion } from '../src/thread/motion';

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal('window', {
    matchMedia: vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('calm motion', () => {
  it('scrolls smoothly by default', () => {
    stubMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(calmScrollBehavior()).toBe('smooth');
  });

  it('drops to instant scrolling under reduced motion', () => {
    stubMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(calmScrollBehavior()).toBe('auto');
  });

  it('stays safe where window is unavailable', () => {
    expect(prefersReducedMotion()).toBe(false);
    expect(calmScrollBehavior()).toBe('smooth');
  });
});
