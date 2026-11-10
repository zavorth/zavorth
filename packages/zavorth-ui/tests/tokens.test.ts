import { describe, expect, it } from 'vitest';
import {
  ZAVORTH_THEME_ATTRIBUTE,
  applyTheme,
  resolveTheme,
  tokenVar,
} from '../src/tokens';

describe('theme resolution', () => {
  it('keeps an explicit preference', () => {
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
  });

  it('resolves the system preference from the media query', () => {
    expect(resolveTheme('system', { prefersDark: true })).toBe('dark');
    expect(resolveTheme('system', { prefersDark: false })).toBe('light');
  });

  it('falls back to light when the host cannot read the media query', () => {
    expect(resolveTheme('system')).toBe('light');
  });
});

describe('theme application', () => {
  function createTarget(): {
    attributes: Map<string, string>;
    target: { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
  } {
    const attributes = new Map<string, string>();
    return {
      attributes,
      target: {
        setAttribute: (name, value) => attributes.set(name, value),
        removeAttribute: (name) => attributes.delete(name),
      },
    };
  }

  it('pins the theme on the document root', () => {
    const { attributes, target } = createTarget();
    applyTheme('dark', target);
    expect(attributes.get(ZAVORTH_THEME_ATTRIBUTE)).toBe('dark');
  });

  it('removes the pin so the operating system keeps control', () => {
    const { attributes, target } = createTarget();
    applyTheme('dark', target);
    applyTheme('system', target);
    expect(attributes.has(ZAVORTH_THEME_ATTRIBUTE)).toBe(false);
  });
});

describe('token references', () => {
  it('builds a variable reference for a valid token name', () => {
    expect(tokenVar('--zv-alias-surface-canvas')).toBe('var(--zv-alias-surface-canvas)');
  });

  it('rejects a malformed token name instead of producing empty CSS', () => {
    expect(() => tokenVar('surface-canvas')).toThrow(/Invalid Zavorth token name/);
    expect(() => tokenVar('--zv-Alias-Surface')).toThrow(/Invalid Zavorth token name/);
  });
});
