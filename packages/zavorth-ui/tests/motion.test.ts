import { describe, expect, it, vi } from 'vitest';
import {
  ZAVORTH_MOTION_ATTRIBUTE,
  motionStateAttributes,
  prefersReducedMotion,
} from '../src/motion';

describe('motion state', () => {
  it('omits the attribute for the steady state', () => {
    expect(motionStateAttributes('steady')).toEqual({});
  });

  it('publishes the animating state', () => {
    expect(motionStateAttributes('animating')).toEqual({ [ZAVORTH_MOTION_ATTRIBUTE]: 'animating' });
  });

  it('publishes the dragging state', () => {
    expect(motionStateAttributes('dragging')).toEqual({ [ZAVORTH_MOTION_ATTRIBUTE]: 'dragging' });
  });
});

describe('reduced motion', () => {
  it('reports the operating system preference', () => {
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('matchMedia', matchMedia);
    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    vi.unstubAllGlobals();
  });

  it('does not disable animation when the host cannot answer', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
    vi.unstubAllGlobals();
  });
});
