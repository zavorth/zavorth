/**
 * CLI i18n integration.
 * Provides a thin wrapper for CLI commands to use the shared i18n service.
 */

import { getI18nService } from './ZavorthI18nService.js';
import type { InterpolationVars } from './types.js';

const i18n = getI18nService();

export function tCli(key: string, vars?: InterpolationVars): string {
  return i18n.t(`cli.${key}`, { vars });
}

export function tCommon(key: string, vars?: InterpolationVars): string {
  return i18n.t(`common.${key}`, { vars });
}

export function tError(key: string, vars?: InterpolationVars): string {
  return i18n.t(`errors.${key}`, { vars });
}

/**
 * Resolve the CLI locale through the unified registry chain (env priority →
 * canonical aliases → default). The result is the canonical tag; unknown but
 * well-formed tags pass through for on-demand resolution.
 */
export function detectCliLanguage(env: Record<string, string | undefined> = process.env): string {
  return i18n.resolveFromSource({ env });
}

export function initCliLocale(env?: Record<string, string | undefined>): void {
  const locale = i18n.resolveFromSource({ env: env || process.env });
  i18n.setLocale(locale);
}
