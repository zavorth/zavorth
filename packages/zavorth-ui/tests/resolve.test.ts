// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearResolvedTokenColors,
  resolveTokenColor,
  toHexColor,
} from '../src/tokens';

const PROBE_ID = 'zv-token-probe';

afterEach(() => {
  clearResolvedTokenColors();
  document.getElementById(PROBE_ID)?.remove();
  vi.restoreAllMocks();
});

describe('token colour resolution', () => {
  it('writes and reads the CSS property it was asked for', () => {
    const value = resolveTokenColor('--zv-alias-surface-canvas', 'backgroundColor');

    const probe = document.getElementById(PROBE_ID);
    expect(probe).not.toBeNull();
    expect(probe?.style.backgroundColor).toBe('var(--zv-alias-surface-canvas)');
    expect(value).not.toBe('');
  });

  it('resolves the text colour through the color property', () => {
    const value = resolveTokenColor('--zv-alias-text-primary');

    const probe = document.getElementById(PROBE_ID);
    expect(probe?.style.color).toBe('var(--zv-alias-text-primary)');
    expect(value).not.toBe('');
  });

  it('resolves the border colour through the border property', () => {
    const value = resolveTokenColor('--zv-alias-border-default', 'borderTopColor');

    const probe = document.getElementById(PROBE_ID);
    expect(probe?.style.borderTopColor).toBe('var(--zv-alias-border-default)');
    expect(value).not.toBe('');
  });

  it('caches a resolution until the cache is cleared', () => {
    const getComputedStyle = vi.spyOn(window, 'getComputedStyle');

    resolveTokenColor('--zv-alias-text-primary');
    resolveTokenColor('--zv-alias-text-primary');
    expect(getComputedStyle).toHaveBeenCalledTimes(1);

    clearResolvedTokenColors();
    resolveTokenColor('--zv-alias-text-primary');
    expect(getComputedStyle).toHaveBeenCalledTimes(2);
  });

  it('caches every property of a token separately', () => {
    const getComputedStyle = vi.spyOn(window, 'getComputedStyle');

    resolveTokenColor('--zv-alias-surface-canvas', 'color');
    resolveTokenColor('--zv-alias-surface-canvas', 'backgroundColor');

    expect(getComputedStyle).toHaveBeenCalledTimes(2);
  });
});

describe('hex conversion', () => {
  it('converts an rgb triplet', () => {
    expect(toHexColor('rgb(24, 23, 29)')).toBe('#18171d');
  });

  it('converts a modern space separated rgb value', () => {
    expect(toHexColor('rgb(24 23 29)')).toBe('#18171d');
  });

  it('drops the alpha channel', () => {
    expect(toHexColor('rgba(90, 120, 226, 0.35)')).toBe('#5a78e2');
  });

  it('keeps a value it does not understand', () => {
    expect(toHexColor('oklch(0.7 0.1 250)')).toBe('oklch(0.7 0.1 250)');
    expect(toHexColor('#5a78e2')).toBe('#5a78e2');
  });
});
