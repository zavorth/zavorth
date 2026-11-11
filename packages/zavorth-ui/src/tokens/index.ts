import { ZAVORTH_PALETTE, ZAVORTH_PALETTE_FAMILIES } from './palette';

export { ZAVORTH_PALETTE, ZAVORTH_PALETTE_FAMILIES };
export type { ZavorthPaletteFamily } from './palette';

export { clearResolvedTokenColors, resolveTokenColor, toHexColor } from './resolve';
export type { TokenColorProperty } from './resolve';

/** Theme the host can request. `system` follows the operating system. */
export type ZavorthThemePreference = 'light' | 'dark' | 'system';

/** Theme that is actually applied after resolving `system`. */
export type ZavorthTheme = 'light' | 'dark';

export const ZAVORTH_THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

/** Attribute the host sets on the document root to pin a theme. */
export const ZAVORTH_THEME_ATTRIBUTE = 'data-zv-theme';

export interface ThemeResolverOptions {
  /** Media query used to resolve `system`. Defaults to the OS colour scheme. */
  readonly prefersDark?: boolean;
}

/**
 * Resolves a theme preference into the theme that must be rendered.
 *
 * `system` resolves through the operating system when the host can read it, and
 * falls back to `light` when there is no media-query access (server rendering,
 * tests, a non-browser host).
 */
export function resolveTheme(
  preference: ZavorthThemePreference,
  options: ThemeResolverOptions = {},
): ZavorthTheme {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return options.prefersDark === true ? 'dark' : 'light';
}

/** Minimal surface of the document root the theme is applied to. */
export interface ThemeTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/**
 * Applies a theme preference to the document root.
 *
 * `system` removes the attribute entirely so that `color-scheme: light dark`
 * keeps following the operating system instead of being pinned by the host.
 */
export function applyTheme(preference: ZavorthThemePreference, target: ThemeTarget): void {
  if (preference === 'system') {
    target.removeAttribute(ZAVORTH_THEME_ATTRIBUTE);
    return;
  }
  target.setAttribute(ZAVORTH_THEME_ATTRIBUTE, preference);
}

/**
 * Reads the operating system colour scheme preference.
 *
 * Returns `undefined` when the host has no media-query access, so callers can
 * distinguish "no preference" from "prefers light".
 */
export function readSystemPrefersDark(): boolean | undefined {
  if (typeof globalThis === 'undefined') {
    return undefined;
  }
  const view = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
  if (typeof view.matchMedia !== 'function') {
    return undefined;
  }
  return view.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Builds a `var(...)` reference for a token name.
 *
 * The name is validated so a typo fails at the call site instead of producing
 * a silently empty CSS value.
 */
export function tokenVar(name: string): string {
  if (!/^--zv-[a-z0-9-]+$/.test(name)) {
    throw new Error(`Invalid Zavorth token name: ${name}`);
  }
  return `var(${name})`;
}
