/**
 * Prose must not register as a type. The previous implementation counted `any` with a
 * word-boundary regex over raw file text, so the English word in a comment or a string
 * literal was indistinguishable from the TypeScript `any` type.
 *
 * This file contains no `any` type and must produce zero findings.
 */

// any of these branches are fine
/* this function returns any value the caller wants */
export const HINT = 'any';

// type any is banned
export function describe(value: string): string {
  return `${HINT}:${value}`;
}

/**
 * @returns {any} in prose only; the real signature below is concrete.
 */
export function concretely(value: number): number {
  return value * 2;
}