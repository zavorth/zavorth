/**
 * Zero-effort command resolution for the Unified Command Architecture.
 *
 * Users should never have to memorize exact command names. The natural-language
 * vocabulary is per-locale DATA owned by the localization catalogs — this
 * module stays pure and language-free: exact roots, legacy aliases, prefixes
 * and typos resolve deterministically, and the caller injects the active
 * locale's vocabulary (see commandIntentVocabulary.ts).
 */

import { CANONICAL_ROOTS, COMMAND_ALIASES } from './commandCatalog.js';

/** Where a resolution came from — drives confidence and telemetry. */
export type CommandIntentSource = 'exact' | 'alias' | 'natural' | 'fuzzy';

export interface CommandIntent {
  /** Canonical root id the input resolves to. */
  readonly canonical: string;
  /** Subcommand to append (`conectar` → channels + pair). */
  readonly subcommand?: string;
  readonly confidence: number;
  readonly source: CommandIntentSource;
}

/**
 * Natural-language vocabulary for one locale: typed word → action.
 * Loaded from the localization catalogs; never hardcoded here.
 */
export type CommandIntentVocabulary = Readonly<Record<string, { root: string; sub?: string }>>;

const ROOT_IDS: readonly string[] = CANONICAL_ROOTS.map((root) => root.id);

function vocabularyOf(vocabulary: CommandIntentVocabulary): string[] {
  return Object.keys(vocabulary);
}

/** Damerau-Levenshtein (adjacent transposition counts 1) with early exit. */
function editDistanceWithin(a: string, b: string, max: number): number {
  if (a === b) {
    return 0;
  }
  if (Math.abs(a.length - b.length) > max) {
    return max + 1;
  }
  let prev2: number[] | null = null;
  let previous: number[] = [];
  for (let j = 0; j <= b.length; j += 1) {
    previous.push(j);
  }
  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && prev2) {
        value = Math.min(value, prev2[j - 2] + 1);
      }
      current.push(value);
      if (value < rowMin) {
        rowMin = value;
      }
    }
    if (rowMin > max) {
      return max + 1;
    }
    prev2 = previous;
    previous = current;
  }
  return previous[b.length];
}

function intentFromName(
  name: string,
  vocabulary: CommandIntentVocabulary,
): CommandIntent | null {
  if (ROOT_IDS.includes(name)) {
    return { canonical: name, confidence: 1, source: 'exact' };
  }
  // A natural word that names a full action (implies a subcommand) is more
  // specific than a bare alias: `conectar` means `channels pair`.
  const natural = vocabulary[name];
  if (natural?.sub) {
    return { canonical: natural.root, subcommand: natural.sub, confidence: 0.95, source: 'natural' };
  }
  if (name in COMMAND_ALIASES) {
    return { canonical: COMMAND_ALIASES[name], confidence: 1, source: 'alias' };
  }
  if (natural) {
    return { canonical: natural.root, confidence: 0.95, source: 'natural' };
  }
  return null;
}

/**
 * Resolve free-form input to a canonical root. Order: exact → natural-with-
 * subcommand → alias → natural → unique/agreeing prefix → typo tolerance.
 * Returns null when nothing matches, so callers keep their own fallback.
 */
export function resolveCommandIntent(
  input: string,
  vocabulary: CommandIntentVocabulary = {},
): CommandIntent | null {
  const token = String(input || '').trim().toLowerCase();
  if (!token) {
    return null;
  }
  const direct = intentFromName(token, vocabulary);
  if (direct) {
    return direct;
  }
  const knownNames = [...ROOT_IDS, ...Object.keys(COMMAND_ALIASES), ...vocabularyOf(vocabulary)];
  const prefixed = knownNames.filter((name) => name.startsWith(token));
  if (prefixed.length > 0) {
    // A prefix is accepted when it is unique, or when every candidate agrees
    // (`mem` → memory + memória, both the memory root).
    const resolvedIntents = prefixed.map((name) => intentFromName(name, vocabulary));
    const first = resolvedIntents[0];
    const agrees = first !== null && resolvedIntents.every(
      (candidate) => candidate !== null
        && candidate.canonical === first.canonical
        && candidate.subcommand === first.subcommand,
    );
    if (prefixed.length === 1 || agrees) {
      return first ? { ...first, confidence: 0.8, source: 'fuzzy' } : null;
    }
  }
  const maxDistance = token.length >= 7 ? 2 : 1;
  const close = knownNames
    .map((name) => ({ name, distance: editDistanceWithin(token, name, maxDistance) }))
    .filter((candidate) => candidate.distance <= maxDistance)
    .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name));
  if (close.length === 1 || (close.length > 1 && close[0].distance < close[1].distance)) {
    const resolved = intentFromName(close[0].name, vocabulary);
    return resolved ? { ...resolved, confidence: 0.7, source: 'fuzzy' } : null;
  }
  return null;
}

/** Ranked "did you mean" candidates for an unresolved input. */
export function suggestCommands(
  input: string,
  limit = 3,
  vocabulary: CommandIntentVocabulary = {},
): string[] {
  const token = String(input || '').trim().toLowerCase();
  if (!token) {
    return [];
  }
  const scored = [...ROOT_IDS, ...Object.keys(COMMAND_ALIASES), ...vocabularyOf(vocabulary)]
    .filter((name) => name !== token)
    .map((name) => {
      if (name.startsWith(token)) {
        return { name, score: 0 };
      }
      return { name, score: editDistanceWithin(token, name, 2) };
    })
    .filter((candidate) => candidate.score <= 2)
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
  return scored.slice(0, Math.max(0, limit)).map((candidate) => candidate.name);
}
