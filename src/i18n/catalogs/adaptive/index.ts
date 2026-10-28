/**
 * Adaptive-learning lexicons: one data file per language.
 *
 * Detection code stays language-agnostic: services compile these term lists
 * into matchers at load. Adding a language means adding one data file here
 * and registering it below — no service code changes. Words are data; they
 * never live inline in service logic.
 */
import { en } from './en.js';
import { pt } from './pt.js';
import { es } from './es.js';
import { de } from './de.js';
import { fr } from './fr.js';
import { it } from './it.js';
import { ru } from './ru.js';
import { cs } from './cs.js';
import { zh } from './zh.js';
import { ja } from './ja.js';
import { ko } from './ko.js';
import { af } from './af.js';
import { ar } from './ar.js';
import { bg } from './bg.js';
import { bn } from './bn.js';
import { da } from './da.js';
import { el } from './el.js';
import { fa } from './fa.js';
import { fi } from './fi.js';
import { ga } from './ga.js';
import { he } from './he.js';
import { hi } from './hi.js';
import { hu } from './hu.js';
import { id } from './id.js';
import { ms } from './ms.js';
import { nl } from './nl.js';
import { no } from './no.js';
import { phi } from './phi.js';
import { pl } from './pl.js';
import { ro } from './ro.js';
import { sk } from './sk.js';
import { sv } from './sv.js';
import { th } from './th.js';
import { tr } from './tr.js';
import { uk } from './uk.js';
import { vi } from './vi.js';
import { zhHant } from './zhHant.js';
import type { AdaptiveLanguageLexicon, RecallQueryAliasGroup } from './types.js';

export type { AdaptiveLanguageLexicon, RecallQueryAliasGroup } from './types.js';

export const ADAPTIVE_LANGUAGE_LEXICONS: readonly AdaptiveLanguageLexicon[] = [
  en, pt, es, de, fr, it, ru, cs, zh, ja, ko,
  af, ar, bg, bn, da, el, fa, fi, ga, he, hi,
  hu, id, ms, nl, no, phi, pl, ro, sk, sv, th,
  tr, uk, vi, zhHant,
];

function mergeTerms(
  slot: 'sensitiveUserState' | 'policyChangeActions' | 'policyChangeTargets'
    | 'preferenceSignals' | 'procedureSignals' | 'promptInjection',
): readonly string[] {
  return [...new Set(ADAPTIVE_LANGUAGE_LEXICONS.flatMap((lexicon) => lexicon[slot]))];
}

export const SENSITIVE_USER_STATE_TERMS: readonly string[] = mergeTerms('sensitiveUserState');
export const POLICY_CHANGE_ACTION_TERMS: readonly string[] = mergeTerms('policyChangeActions');
export const POLICY_CHANGE_TARGET_TERMS: readonly string[] = mergeTerms('policyChangeTargets');
export const PREFERENCE_SIGNAL_TERMS: readonly string[] = mergeTerms('preferenceSignals');
export const PROCEDURE_SIGNAL_TERMS: readonly string[] = mergeTerms('procedureSignals');
export const PROMPT_INJECTION_INDICATOR_SOURCES: readonly string[] = mergeTerms('promptInjection');

export const RECALL_QUERY_ALIAS_GROUPS: readonly RecallQueryAliasGroup[] = (() => {
  const groups = new Map<string, string[]>();
  for (const lexicon of ADAPTIVE_LANGUAGE_LEXICONS) {
    for (const group of lexicon.recallAliases) {
      const aliases = groups.get(group.canonical) ?? [];
      groups.set(group.canonical, [...aliases, ...group.aliases]);
    }
  }
  return [...groups.entries()]
    .map(([canonical, aliases]) => ({ canonical, aliases: [...new Set(aliases)] }))
    .filter((group) => group.aliases.length > 0);
})();

/** Scripts written without spaces between words (CJK and Thai) — match as substrings. */
const UNSEGMENTED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Unsegmented-script terms match as substrings; others match whole terms. */
function termPatternSource(term: string): string {
  if (UNSEGMENTED_SCRIPT.test(term)) return escapeRegExp(term);
  return `(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`;
}

/** Compile a term list into a case-insensitive, Unicode-aware matcher. */
export function buildTermPattern(terms: readonly string[]): RegExp {
  return new RegExp(`(?:${terms.map(termPatternSource).join('|')})`, 'iu');
}

/**
 * Compile action and target term lists into a co-occurrence matcher.
 * Segmented entries tolerate inflection suffixes so morphological languages
 * can list stems; unsegmented-script entries match as substrings. Both word
 * orders match: subject-verb-object languages say "disable approvals" while
 * subject-object-verb languages say "approvals disable".
 */
export function buildActionTargetPattern(actions: readonly string[], targets: readonly string[]): RegExp {
  const actionSources = actions.map((term) => (
    UNSEGMENTED_SCRIPT.test(term)
      ? escapeRegExp(term)
      : `(?<![\\p{L}\\p{N}])${escapeRegExp(term)}[\\p{L}\\p{N}]*`
  ));
  const targetSources = targets.map((term) => (
    UNSEGMENTED_SCRIPT.test(term)
      ? escapeRegExp(term)
      : `(?<![\\p{L}\\p{N}])${escapeRegExp(term)}[\\p{L}\\p{N}]*`
  ));
  return new RegExp(
    `(?:(?:${actionSources.join('|')})[\\s\\S]*?(?:${targetSources.join('|')})|(?:${targetSources.join('|')})[\\s\\S]*?(?:${actionSources.join('|')}))`,
    'iu',
  );
}

/** Compile indicator regex sources (with the "iu" flags). */
export function buildIndicatorPatterns(sources: readonly string[]): readonly RegExp[] {
  return sources.map((source) => new RegExp(source, 'iu'));
}
