import { ZAVORTH_PALETTE, ZAVORTH_PALETTE_FAMILIES } from './palette';

export { ZAVORTH_PALETTE, ZAVORTH_PALETTE_FAMILIES };
export type { ZavorthPaletteFamily } from './palette';

export { clearResolvedTokenColors, resolveTokenColor, toHexColor } from './resolve';
export type { TokenColorProperty } from './resolve';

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
