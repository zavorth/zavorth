/**
 * Natural-language command vocabulary — per-locale DATA from the localization
 * catalogs, never hardcoded. English is the base layer every locale inherits;
 * each locale's own words layer on top, so no language is privileged.
 */

import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';
import { CANONICAL_ROOTS } from './commandCatalog.js';
import type { CommandIntentVocabulary } from './commandIntent.js';

const ROOT_IDS = new Set(CANONICAL_ROOTS.map((root) => root.id));
const INTENT_KEY_PREFIX = 'command.intent.';

/** Parse a native section into a vocabulary, dropping malformed entries. */
function parseSection(section: Record<string, string> | null): CommandIntentVocabulary {
  const vocabulary: Record<string, { root: string; sub?: string }> = {};
  if (!section) {
    return vocabulary;
  }
  for (const [key, value] of Object.entries(section)) {
    if (!key.startsWith(INTENT_KEY_PREFIX)) {
      continue;
    }
    const word = key.slice(INTENT_KEY_PREFIX.length);
    const parts = String(value).trim().split(/\s+/).filter(Boolean);
    if (!word || !ROOT_IDS.has(parts[0])) {
      continue;
    }
    vocabulary[word] = parts[1] ? { root: parts[0], sub: parts[1] } : { root: parts[0] };
  }
  return vocabulary;
}

/**
 * Vocabulary for the active (or given) locale, layered over the English base:
 * `{ ...english, ...active }`. The data lives in the catalog `native`
 * sections (`command.intent.<word>` → `root [subcommand]`).
 */
export function getCommandIntentVocabulary(locale?: string): CommandIntentVocabulary {
  const i18n = getI18nService();
  const base = parseSection(i18n.getNamespaceSection('native', 'en'));
  const active = parseSection(i18n.getNamespaceSection('native', locale ?? i18n.getLocale()));
  return { ...base, ...active };
}
