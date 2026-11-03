/**
 * Zavorth Runtime Environment Accessor
 *
 * Single reader for non-secret environment values (behavioral toggles,
 * runtime paths, dynamic lookups). Secrets live in `credentials.ts` and are
 * resolved through typed domain groups.
 *
 * Precedence: explicit argument > process.env > zavorth.yml (flat key lookup).
 *
 * This module is the only place allowed to read `process.env` for
 * non-secret values. See `config/env-boundary-ratchet.json`.
 */

import { loadZavorthYaml } from './zavorthYaml.js';

/** Reads a raw environment string. Returns undefined when absent or blank. */
export function envString(name: string, explicit?: string): string | undefined {
  if (explicit !== undefined) {
    const trimmed = explicit.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  const raw = process.env[name];
  if (raw !== undefined && raw.trim().length > 0) {
    return raw.trim();
  }

  const yaml = loadZavorthYaml() as unknown as Record<string, unknown>;
  const yamlValue = yaml?.[name];
  if (typeof yamlValue === 'string' && yamlValue.trim().length > 0) {
    return yamlValue.trim();
  }

  return undefined;
}

/** Reads an environment string with a fallback default. */
export function envStringOr(name: string, fallback: string, explicit?: string): string {
  return envString(name, explicit) ?? fallback;
}

/** Reads a boolean environment flag. Accepts 1/true/yes/on as true. */
export function envBoolean(name: string, explicit?: string): boolean {
  const value = envString(name, explicit);
  if (value === undefined) return false;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(value.toLowerCase());
}

/** Reads a numeric environment value. Returns undefined when absent or unparsable. */
export function envNumber(name: string, explicit?: string): number | undefined {
  const value = envString(name, explicit);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Reads a numeric environment value with a fallback default. */
export function envNumberOr(name: string, fallback: number, explicit?: string): number {
  return envNumber(name, explicit) ?? fallback;
}

/** Reads a comma-separated environment list. */
export function envList(name: string, explicit?: string): string[] {
  const value = envString(name, explicit);
  if (value === undefined) return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** True when the environment variable is present and non-blank. */
export function envPresent(name: string): boolean {
  return envString(name) !== undefined;
}

/**
 * Resolves a value from an explicit override map first, then the environment.
 * Used by surfaces that already receive CLI options.
 */
export function envValueWithOverride<T extends string>(
  overrides: Record<string, T | undefined> | undefined,
  name: string,
  fallback: T,
): T {
  const override = overrides?.[name];
  if (override !== undefined) return override;
  const fromEnv = envString(name);
  return (fromEnv as T | undefined) ?? fallback;
}
