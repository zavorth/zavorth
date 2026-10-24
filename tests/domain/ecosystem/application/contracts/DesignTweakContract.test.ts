/**
 * Design tweaks — the token panel, deterministic end to end.
 *
 * These tests prove the internal path of a slider movement: the panel builds
 * from resolved tokens, a tweak patches without any model in the loop, and
 * the live contrast check names the consequence while the hand is still on
 * the slider.
 */

import { describe, expect, it } from '@jest/globals';
import {
  ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
  resolveDesignTokenSet,
  type DesignTokenSet,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignTokenContract.js';
import {
  applyDesignTweak,
  auditDesignContrast,
  auditTokenContrast,
  buildDesignTweaks,
  computeContrastRatio,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignTweakContract.js';

function tokenSet(tokens: DesignTokenSet['tokens']): DesignTokenSet {
  return {
    contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
    id: 'brand-x',
    label: 'Brand X',
    version: '1.0.0',
    tokens,
  };
}

const BRAND = tokenSet({
  'color-primary': { kind: 'color', value: '#3366ff' },
  'color-text': { kind: 'color', value: '#1a1a2e' },
  'color-surface': { kind: 'color', value: '#ffffff' },
  'spacing-md': { kind: 'spacing', value: '16px' },
  'radius-lg': { kind: 'radius', value: '12px' },
  'text-base': {
    kind: 'typography',
    value: { fontFamily: '"Inter", sans-serif', fontSize: '1rem', fontWeight: '400' },
  },
});

function resolveOrThrow(set: DesignTokenSet) {
  const resolution = resolveDesignTokenSet(set);
  if (!resolution.ok) {
    throw new Error(`The fixture must resolve: ${resolution.issues.join('; ')}`);
  }
  return resolution;
}

describe('the tweak panel builds from the resolved tokens', () => {
  it('offers deterministic bounds for lengths and none for colors', () => {
    const tweaks = buildDesignTweaks(resolveOrThrow(BRAND));

    const spacing = tweaks.find((tweak) => tweak.name === 'spacing-md');
    expect(spacing).toMatchObject({ unit: 'px', min: 0, max: 128, step: 1 });

    const radius = tweaks.find((tweak) => tweak.name === 'radius-lg');
    expect(radius).toMatchObject({ unit: 'px', min: 0, max: 128, step: 1 });

    const color = tweaks.find((tweak) => tweak.name === 'color-primary');
    expect(color).toMatchObject({ name: 'color-primary', kind: 'color', value: '#3366ff' });
    expect(color?.min).toBeUndefined();

    const typography = tweaks.find((tweak) => tweak.name === 'text-base');
    expect(typography?.kind).toBe('typography');
  });
});

describe('a slider movement', () => {
  it('patches, resolves and serializes in one call, with no model in the loop', () => {
    const result = applyDesignTweak(BRAND, { name: 'spacing-md', value: '24px' });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.set.tokens['spacing-md']).toEqual({ kind: 'spacing', value: '24px' });
    expect(result.css).toContain('--spacing-md: 24px;');
    expect(result.css).toContain('--color-primary: #3366ff;');
  });

  it('keeps the rest of the set untouched', () => {
    const result = applyDesignTweak(BRAND, { name: 'radius-lg', value: '8px' });
    if (!result.ok) {
      throw new Error('The fixture tweak must apply.');
    }
    expect(result.set.tokens['spacing-md']).toEqual({ kind: 'spacing', value: '16px' });
    expect(result.set.tokens['text-base']).toEqual(BRAND.tokens['text-base']);
  });

  it('refuses to tweak a token that does not exist', () => {
    const result = applyDesignTweak(BRAND, { name: 'color-brand-new', value: '#ffffff' });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.issues.join(' ')).toContain('color-brand-new');
  });

  it('sets an alias to a concrete value, leaving the primitive it pointed at alone', () => {
    const set = tokenSet({
      'color-blue-600': { kind: 'color', value: '#3366ff' },
      'color-primary': { kind: 'ref', ref: 'color-blue-600' },
    });
    const result = applyDesignTweak(set, { name: 'color-primary', value: '#1122aa' });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.css).toContain('--color-primary: #1122aa;');
    expect(result.set.tokens['color-blue-600']).toEqual({ kind: 'color', value: '#3366ff' });
  });
});

describe('the live contrast check', () => {
  it('computes the WCAG ratio', () => {
    expect(computeContrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(computeContrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
    expect(computeContrastRatio('#000000', '#000000')).toBeCloseTo(1, 0);
    // A common brand-blue on white: strong for large text, borderline for body.
    const ratio = computeContrastRatio('#3366ff', '#ffffff');
    expect(ratio).not.toBeNull();
    expect(ratio).toBeGreaterThan(3);
    expect(ratio).toBeLessThan(5);
  });

  it('judges against the WCAG AA thresholds', () => {
    const strong = auditDesignContrast({ foreground: '#000000', background: '#ffffff' });
    expect(strong.passesNormalText).toBe(true);
    expect(strong.passesLargeText).toBe(true);

    const weak = auditDesignContrast({ foreground: '#777777', background: '#ffffff' });
    expect(weak.ratio).not.toBeNull();
    expect(weak.ratio).toBeLessThan(4.5);
    expect(weak.passesNormalText).toBe(false);
    expect(weak.passesLargeText).toBe(true);
  });

  it('says not assessable instead of guessing', () => {
    const unknown = auditDesignContrast({ foreground: 'var(--x)', background: '#ffffff' });
    expect(unknown.ratio).toBeNull();
    expect(unknown.passesNormalText).toBeNull();
    expect(unknown.passesLargeText).toBeNull();
  });

  it('reads hsl() colors, the way stylesheets write them', () => {
    const ratio = computeContrastRatio('hsl(0, 0%, 0%)', 'hsl(0, 0%, 100%)');
    expect(ratio).toBeCloseTo(21, 1);
  });

  it('reads the named colors stylesheets use, composed like the surface renders', () => {
    // A translucent white over black reads as a light gray, not as white.
    const solid = computeContrastRatio('white', 'black');
    const translucent = computeContrastRatio('rgba(255, 255, 255, 0.7)', 'black');
    expect(solid).toBeCloseTo(21, 1);
    expect(translucent).not.toBeNull();
    expect(translucent ?? 0).toBeLessThan(solid ?? 0);
    expect(translucent ?? 0).toBeGreaterThan(1);
  });

  it('judges a pair of tokens by name', () => {
    const resolution = resolveOrThrow(BRAND);
    const check = auditTokenContrast(resolution, { foreground: 'color-text', background: 'color-surface' });
    expect(check?.passesNormalText).toBe(true);
  });

  it('refuses to judge a pair that is not two colors', () => {
    const resolution = resolveOrThrow(BRAND);
    expect(
      auditTokenContrast(resolution, { foreground: 'spacing-md', background: 'color-surface' }),
    ).toBeNull();
    expect(
      auditTokenContrast(resolution, { foreground: 'color-missing', background: 'color-surface' }),
    ).toBeNull();
  });

  it('names the consequence while the hand is still on the slider', () => {
    // The full path of the panel: drag the text color to a low-contrast
    // value, and the ruler speaks before the operator moves on.
    const dragged = applyDesignTweak(BRAND, { name: 'color-text', value: '#a0a0c0' });
    expect(dragged.ok).toBe(true);
    if (!dragged.ok) {
      return;
    }
    const check = auditTokenContrast(resolveOrThrow(dragged.set), {
      foreground: 'color-text',
      background: 'color-surface',
    });
    expect(check?.passesNormalText).toBe(false);
  });
});
