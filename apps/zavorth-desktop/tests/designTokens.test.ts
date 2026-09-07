import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { zavorthThemePresets } from '../src/themePresets';

const desktopRoot = resolve(__dirname, '..');
const designSystemCss = readFileSync(resolve(desktopRoot, 'src', 'styles', 'design-system.css'), 'utf8');
const premiumShellCss = readFileSync(resolve(desktopRoot, 'src', 'styles', 'premium-shell.css'), 'utf8');

interface Rgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseHex(raw: string): Rgb | null {
  const hex = raw.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(hex);
  if (short) {
    const [r, g, b] = short[1].split('').map((part) => Number.parseInt(part + part, 16));
    return { r, g, b, a: 1 };
  }
  const full = /^#([0-9a-f]{6})$/.exec(hex);
  if (!full) return null;
  return {
    r: Number.parseInt(full[1].slice(0, 2), 16),
    g: Number.parseInt(full[1].slice(2, 4), 16),
    b: Number.parseInt(full[1].slice(4, 6), 16),
    a: 1,
  };
}

function splitTopLevel(value: string, separators: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (depth === 0 && separators.includes(char)) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function mixChannel(first: number, second: number, weight: number): number {
  return Math.round(first * weight + second * (1 - weight));
}

function mix(first: Rgb, second: Rgb, weight: number): Rgb {
  return {
    r: mixChannel(first.r, second.r, weight),
    g: mixChannel(first.g, second.g, weight),
    b: mixChannel(first.b, second.b, weight),
    a: first.a * weight + second.a * (1 - weight),
  };
}

type Scope = Map<string, string>;

function collectDeclarations(css: string, matches: (selector: string) => boolean): Scope {
  const scope: Scope = new Map();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  let rule: RegExpExecArray | null;
  while ((rule = rulePattern.exec(clean)) !== null) {
    const selectors = rule[1].split(',').map((part) => part.trim());
    if (!selectors.some(matches)) continue;
    const declarations = rule[2].split(';');
    for (const declaration of declarations) {
      const separator = declaration.indexOf(':');
      if (separator < 0) continue;
      const name = declaration.slice(0, separator).trim();
      const value = declaration.slice(separator + 1).trim();
      if (name.startsWith('--') && value) scope.set(name, value);
    }
  }
  return scope;
}

function resolveColor(raw: string, scope: Scope, depth = 0): Rgb {
  if (depth > 12) throw new Error(`token cycle resolving ${raw}`);
  const value = raw.trim();
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = parseHex(value);
  if (hex) return hex;
  const variable = /^var\(\s*(--[a-z0-9-]+)\s*(,\s*(.+))?\)$/i.exec(value);
  if (variable) {
    const stored = scope.get(variable[1]);
    if (stored) return resolveColor(stored, scope, depth + 1);
    if (variable[3]) return resolveColor(variable[3], scope, depth + 1);
    throw new Error(`unresolved token ${variable[1]}`);
  }
  const mixCall = /^color-mix\(\s*in srgb\s*,\s*(.+)\)$/i.exec(value);
  if (mixCall) {
    const [firstRaw, secondRaw] = splitTopLevel(mixCall[1], ',');
    const [firstColorRaw, firstWeightRaw] = splitTopLevel(firstRaw, ' ');
    const firstColor = resolveColor(firstColorRaw, scope, depth + 1);
    const weight = firstWeightRaw ? Number.parseFloat(firstWeightRaw) / 100 : 0.5;
    const secondColor = resolveColor(secondRaw, scope, depth + 1);
    return mix(firstColor, secondColor, weight);
  }
  throw new Error(`unsupported color ${value}`);
}

function luminance(color: Rgb): number {
  const channel = (part: number): number => {
    const linear = part / 255;
    return linear <= 0.03928 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrastRatio(first: Rgb, second: Rgb): number {
  const lighter = Math.max(luminance(first), luminance(second));
  const darker = Math.min(luminance(first), luminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function buildScope(dark: boolean): Scope {
  const scope = collectDeclarations(
    designSystemCss,
    (selector) => dark
      ? selector.includes('.theme-dark') || selector.includes('[data-theme="dark"]')
      : selector === ':root',
  );
  const overrides = collectDeclarations(
    premiumShellCss,
    (selector) => (dark ? selector === '.zvd-app.theme-dark' : selector === '.zvd-app'),
  );
  for (const [name, value] of overrides) scope.set(name, value);
  return scope;
}

function withSeedAccent(scope: Scope, seed: string): Scope {
  const next = new Map(scope);
  next.set('--zvd-seed-accent', seed);
  return next;
}

describe('design tokens', () => {
  it('exposes glass and layering tokens', () => {
    for (const token of ['--zvd-glass-blur', '--zvd-glass-opacity', '--zvd-overlay', '--zvd-z-modal', '--zvd-z-popover']) {
      expect(designSystemCss.includes(token), token).toBe(true);
    }
  });

  it.each([false, true])('keeps body text AA in the %s theme', (dark) => {
    const scope = buildScope(dark);
    for (const surface of ['--zvd-bg', '--zvd-surface', '--zvd-surface-panel']) {
      expect(contrastRatio(resolveColor(`var(${surface})`, scope), resolveColor('var(--zvd-text)', scope))).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(resolveColor(`var(${surface})`, scope), resolveColor('var(--zvd-muted)', scope))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps accent-strong AA on panels for every accent preset', () => {
    for (const preset of Object.values(zavorthThemePresets)) {
      const seed = String(preset.cssVars['--zvd-seed-accent']);
      for (const dark of [false, true]) {
        const scope = withSeedAccent(buildScope(dark), seed);
        const ratio = contrastRatio(
          resolveColor('var(--zvd-surface-panel)', scope),
          resolveColor('var(--zvd-accent-strong)', scope),
        );
        expect(ratio, `${seed} ${dark ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
