/**
 * CLI copy resolution for the Unified Command Architecture.
 *
 * Descriptions and panel copy live in the localization catalogs
 * (`command.*` keyed by the canonical catalog's descriptionKeys, `cli.*`
 * for shell/panel copy). Every lookup carries the previous English
 * literal as fallback, so a missing catalog entry degrades to the same
 * behavior the components had before — and the locale ladder
 * (ZAVORTH_LANG → LANG → …) decides the language at runtime.
 */

import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';

/** Resolve a dotted catalog key, falling back to the English literal. */
export function cliCopy(key: string, fallback: string): string {
  return getI18nService().t(key, { fallback });
}

/** Humanize a descriptionKey tail (`command.channels.description` → `Channels`). */
export function humanizeDescriptionKey(descriptionKey: string): string {
  const tail = descriptionKey.split('.').slice(1).join(' ');
  const withoutGeneric = tail.replace(/\bdescription\b/i, '').trim();
  return (withoutGeneric || tail)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Description for a command/subcommand: catalog first, humanized key second. */
export function localizedDescription(descriptionKey: string): string {
  return cliCopy(descriptionKey, humanizeDescriptionKey(descriptionKey));
}
