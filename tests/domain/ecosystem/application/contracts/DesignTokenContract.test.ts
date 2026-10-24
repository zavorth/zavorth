/**
 * Design tokens — the identity of a brand as a first-class artifact.
 *
 * These tests prove the internal path of the token layer: extraction from a
 * stylesheet is lossless, refs resolve deterministically or are refused with
 * the offending token named, serialization produces the CSS custom properties
 * every renderer can consume, and a patch is a validated, model-free change.
 */

import { describe, expect, it } from '@jest/globals';
import {
  ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
  applyDesignTokenPatch,
  extractDesignTokensFromCss,
  resolveDesignTokenSet,
  serializeDesignTokensAsCss,
  type DesignTokenSet,
  type DesignTokenValue,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignTokenContract.js';

const BRAND_CSS = [
  ':root {',
  '  --color-primary: #3366ff;',
  '  --color-primary-hover: #6b8fff;',
  '  --spacing-md: 16px;',
  '  --radius-lg: 12px;',
  '  --shadow-card: 0 4px 12px rgba(0, 0, 0, 0.08);',
  '  --font-family-base: "Inter", sans-serif;',
  '}',
].join('\n');

function tokenSet(tokens: Record<string, DesignTokenValue>): DesignTokenSet {
  return {
    contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
    id: 'brand-x',
    label: 'Brand X',
    version: '1.0.0',
    tokens,
  };
}

describe('design token extraction', () => {
  it('extracts every custom property from a stylesheet, classifying only what is certain', () => {
    const extraction = extractDesignTokensFromCss({ id: 'brand-x', label: 'Brand X', css: BRAND_CSS });

    expect(extraction.ok).toBe(true);
    if (!extraction.ok) {
      return;
    }
    expect(extraction.set.tokens['color-primary']).toEqual({ kind: 'color', value: '#3366ff' });
    expect(extraction.set.tokens['spacing-md']).toEqual({ kind: 'spacing', value: '16px' });
    expect(extraction.set.tokens['radius-lg']).toEqual({ kind: 'radius', value: '12px' });
    expect(extraction.set.tokens['shadow-card']).toEqual({
      kind: 'shadow',
      value: '0 4px 12px rgba(0, 0, 0, 0.08)',
    });
    // A font stack is not guessed into a typography token: it stays raw.
    expect(extraction.set.tokens['font-family-base']).toEqual({
      kind: 'raw',
      value: '"Inter", sans-serif',
    });
  });

  it('refuses a stylesheet that declares nothing', () => {
    const extraction = extractDesignTokensFromCss({ id: 'brand-x', label: 'Brand X', css: 'body {}' });

    expect(extraction.ok).toBe(false);
    if (extraction.ok) {
      return;
    }
    expect(extraction.issues.join(' ')).toContain('no custom property');
  });
});

describe('design token resolution', () => {
  it('resolves an alias to the primitive it names', () => {
    const resolution = resolveDesignTokenSet(tokenSet({
      'color-blue-600': { kind: 'color', value: '#3366ff' },
      'color-primary': { kind: 'ref', ref: 'color-blue-600' },
    }));

    expect(resolution.ok).toBe(true);
    if (!resolution.ok) {
      return;
    }
    const primary = resolution.tokens.find((token) => token.name === 'color-primary');
    expect(primary).toEqual({ name: 'color-primary', kind: 'color', value: '#3366ff' });
  });

  it('refuses a ref that names a token that does not exist', () => {
    const resolution = resolveDesignTokenSet(tokenSet({
      'color-primary': { kind: 'ref', ref: 'color-blue-600' },
    }));

    expect(resolution.ok).toBe(false);
    if (resolution.ok) {
      return;
    }
    expect(resolution.issues.join(' ')).toContain('color-primary');
    expect(resolution.issues.join(' ')).toContain('does not exist');
  });

  it('refuses a cycle, naming the tokens involved', () => {
    const resolution = resolveDesignTokenSet(tokenSet({
      'color-a': { kind: 'ref', ref: 'color-b' },
      'color-b': { kind: 'ref', ref: 'color-a' },
    }));

    expect(resolution.ok).toBe(false);
    if (resolution.ok) {
      return;
    }
    expect(resolution.issues.join(' ')).toContain('cycle');
  });

  it('gives a ref the kind of the token it names — the semantic judgement belongs to the critique layer', () => {
    // `color-primary` pointing at a spacing is an authoring mistake, but the
    // token layer resolves aliases deterministically; it does not guess
    // intent. Whether the alias *makes sense* is what the design critique owns.
    const resolution = resolveDesignTokenSet(tokenSet({
      'spacing-md': { kind: 'spacing', value: '16px' },
      'color-primary': { kind: 'ref', ref: 'spacing-md' },
    }));

    expect(resolution.ok).toBe(true);
    if (!resolution.ok) {
      return;
    }
    const primary = resolution.tokens.find((token) => token.name === 'color-primary');
    expect(primary).toEqual({ name: 'color-primary', kind: 'spacing', value: '16px' });
  });
});

describe('design token serialization', () => {
  it('produces the custom properties every renderer can consume', () => {
    const resolution = resolveDesignTokenSet(tokenSet({
      'color-primary': { kind: 'color', value: '#3366ff' },
      'spacing-md': { kind: 'spacing', value: '16px' },
      'text-base': {
        kind: 'typography',
        value: { fontFamily: '"Inter", sans-serif', fontSize: '1rem', fontWeight: '400', lineHeight: '1.5' },
      },
    }));
    if (!resolution.ok) {
      throw new Error('The fixture must resolve.');
    }

    const css = serializeDesignTokensAsCss(resolution.tokens);
    expect(css).toContain('--color-primary: #3366ff;');
    expect(css).toContain('--spacing-md: 16px;');
    expect(css).toContain('--text-base-family: "Inter", sans-serif;');
    expect(css).toContain('--text-base-line-height: 1.5;');
  });

  it('round-trips with extraction: the serialization of a set extracts back to the same values', () => {
    const set = tokenSet({
      'color-primary': { kind: 'color', value: '#3366ff' },
      'spacing-md': { kind: 'spacing', value: '16px' },
    });
    const resolution = resolveDesignTokenSet(set);
    if (!resolution.ok) {
      throw new Error('The fixture must resolve.');
    }
    const css = serializeDesignTokensAsCss(resolution.tokens);
    const extraction = extractDesignTokensFromCss({ id: 'brand-x', label: 'Brand X', css });

    expect(extraction.ok).toBe(true);
    if (!extraction.ok) {
      return;
    }
    expect(extraction.set.tokens['color-primary']).toEqual(set.tokens['color-primary']);
    expect(extraction.set.tokens['spacing-md']).toEqual(set.tokens['spacing-md']);
  });
});

describe('design token patch', () => {
  it('updates a token and adds a new one, without touching the rest', () => {
    const result = applyDesignTokenPatch(
      tokenSet({ 'color-primary': { kind: 'color', value: '#3366ff' } }),
      {
        'color-primary': { kind: 'color', value: '#1122aa' },
        'radius-lg': { kind: 'radius', value: '8px' },
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.set.tokens['color-primary']).toEqual({ kind: 'color', value: '#1122aa' });
    expect(result.set.tokens['radius-lg']).toEqual({ kind: 'radius', value: '8px' });
    expect(result.set.id).toBe('brand-x');
  });

  it('refuses a patch whose value does not hold the contract', () => {
    const result = applyDesignTokenPatch(tokenSet({}), {
      'bad name': { kind: 'color', value: '#ffffff' },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.issues.join(' ')).toContain('kebab-case');
  });
});
