import { createHash } from 'node:crypto';

import { getNeverTranslateTerms } from './glossary.js';
import { SUPPORTED_LOCALES } from './localeContracts.js';
import { extractPlaceholders, hasIcuMessage } from './placeholder-validator.js';

export const TRANSLATION_UNIT_POLICY_VERSION = 1;

export type TranslationUnitKind = 'invariant' | 'mixed' | 'prose';

export type ProtectedSegmentReason =
  | 'placeholder'
  | 'markup'
  | 'code'
  | 'url'
  | 'version'
  | 'acronym'
  | 'glossary';

export interface TranslationTextSegment {
  readonly kind: 'text';
  readonly value: string;
}

export interface TranslationProtectedSegment {
  readonly kind: 'protected';
  readonly value: string;
  readonly reason: ProtectedSegmentReason;
}

export type TranslationSegment = TranslationProtectedSegment | TranslationTextSegment;

export interface TranslationUnit {
  readonly key: string;
  readonly source: string;
  readonly kind: TranslationUnitKind;
  readonly segments: readonly TranslationSegment[];
  readonly fingerprint: string;
}

export interface TranslationUnitContext {
  readonly key?: string;
  readonly protectedTerms?: readonly string[];
}

export interface MaskedTranslationUnit {
  readonly text: string;
  readonly aliases: ReadonlyMap<string, string>;
}

const TOKEN_PATTERNS: readonly { pattern: RegExp; reason: ProtectedSegmentReason }[] = [
  { pattern: /`[^`]+`/g, reason: 'code' },
  { pattern: /```[\s\S]*?```/g, reason: 'code' },
  { pattern: /https?:\/\/[^\s<>()]+/g, reason: 'url' },
  { pattern: /<\/?[a-zA-Z][a-zA-Z0-9_-]*\s*\/?>/g, reason: 'markup' },
  { pattern: /\{\{[a-zA-Z][a-zA-Z0-9_.-]*\}\}|\{[a-zA-Z][a-zA-Z0-9_.-]*\}/g, reason: 'placeholder' },
  { pattern: /\{[a-zA-Z][a-zA-Z0-9_.-]*\s*,\s*(?:plural|select|selectordinal)\s*,?/g, reason: 'markup' },
  { pattern: /\b(?:zero|one|two|few|many|other)\s*\{/g, reason: 'markup' },
  { pattern: /[{}]/g, reason: 'markup' },
  { pattern: /%[sd]/g, reason: 'placeholder' },
  { pattern: /\bv?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/g, reason: 'version' },
  { pattern: /\b[A-Z][A-Z0-9_]{2,}\b/g, reason: 'acronym' },
  // Provider-qualified and versioned technical identifiers, e.g. anthropic/claude-3-opus
  { pattern: /\b[a-z0-9]+(?:[-_./][a-z0-9]+)+\b/g, reason: 'code' },
];

const REASON_PRIORITY: Readonly<Record<ProtectedSegmentReason, number>> = {
  acronym: 1,
  version: 2,
  markup: 3,
  url: 4,
  code: 5,
  placeholder: 6,
  glossary: 7,
};

function collectProtectedTokens(
  source: string,
  protectedTerms: readonly string[],
): { token: string; reason: ProtectedSegmentReason }[] {
  const candidates: { token: string; reason: ProtectedSegmentReason }[] = [];
  for (const token of extractPlaceholders(source)) {
    candidates.push({ token, reason: 'placeholder' });
  }
  for (const { pattern, reason } of TOKEN_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      if (match[0]) candidates.push({ token: match[0], reason });
    }
  }
  for (const term of [...getNeverTranslateTerms(), ...protectedTerms]) {
    if (source.includes(term)) candidates.push({ token: term, reason: 'glossary' });
  }

  const unique = new Map<string, ProtectedSegmentReason>();
  const ordered = candidates.sort(
    (left, right) =>
      right.token.length - left.token.length ||
      REASON_PRIORITY[right.reason] - REASON_PRIORITY[left.reason],
  );
  for (const candidate of ordered) {
    const existing = unique.get(candidate.token);
    if (!existing || REASON_PRIORITY[candidate.reason] > REASON_PRIORITY[existing]) {
      unique.set(candidate.token, candidate.reason);
    }
  }
  return [...unique].map(([token, reason]) => ({ token, reason }));
}

function normalizeSource(source: string): string {
  return source.trim().replace(/\s+/g, ' ');
}

function fingerprint(key: string, kind: TranslationUnitKind, source: string): string {
  return createHash('sha256')
    .update(`${TRANSLATION_UNIT_POLICY_VERSION}|${key}|${kind}|${normalizeSource(source)}`)
    .digest('hex');
}

function segmentSource(
  source: string,
  protectedTerms: readonly string[],
): TranslationSegment[] {
  const protectedTokens = collectProtectedTokens(source, protectedTerms);
  const segments: TranslationSegment[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const next = protectedTokens
      .map((entry) => ({ ...entry, index: source.indexOf(entry.token, cursor) }))
      .filter((entry) => entry.index >= 0)
      .sort((left, right) => left.index - right.index || right.token.length - left.token.length)[0];
    if (!next) {
      segments.push({ kind: 'text', value: source.slice(cursor) });
      break;
    }
    if (next.index > cursor) {
      segments.push({ kind: 'text', value: source.slice(cursor, next.index) });
    }
    segments.push({ kind: 'protected', value: next.token, reason: next.reason });
    cursor = next.index + next.token.length;
  }

  return segments.filter((segment) => segment.value.length > 0);
}

function binaryTerms(): readonly string[] {
  return getNeverTranslateTerms().filter((term) => /^[a-z][a-z0-9._-]*$/.test(term));
}

const SHELL_SAFE_TOKEN =
  /^(?:--?[a-z][\w-]*|\{\{[^{}]*\}\}|\{[^{}]*\}|\[[^\]]*\]|<[^>]*>|\/[^\s]*|[A-Za-z0-9_][\w.,:/=-]*)$/;

const BARE_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?$/i;
const BARE_LOCALHOST = /^localhost(?::\d{1,5})?$/i;
const BARE_EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

const LANGUAGE_SAMPLE_SUFFIX = new RegExp(`_(?:${SUPPORTED_LOCALES.join('|')})$`, 'i');

/**
 * Language fixtures are keyed by the language they intentionally contain, for
 * example `telegram.media.audio_connectivity_es` or
 * `telegram.media.safety_detail_pt`. They exist to exercise per-language
 * behaviour, so they must never be "corrected" into the catalog locale.
 */
function isLanguageSampleKey(key: string): boolean {
  return LANGUAGE_SAMPLE_SUFFIX.test(key);
}

function looksLikeHostPlaceholder(source: string): boolean {
  const value = source.trim();
  return BARE_HOST.test(value) || BARE_LOCALHOST.test(value) || BARE_EMAIL.test(value);
}

function looksLikeCommand(source: string): boolean {
  const stripped = source.trim();
  if (!stripped || /[.!?]/.test(stripped)) return false;

  let rest = stripped.replace(/^\$\s*/, '');
  // Help output aligns a trailing description with a run of two or more
  // spaces ("zavorth setup --json    Output config as JSON"). That gap means
  // prose follows the command, so only the command part stays invariant.
  if (/\S {2,}\S/.test(rest)) return false;
  // Skip leading environment assignments such as ZAVORTH_INSTANCE=work
  const envAssignment = /^([A-Za-z_][A-Za-z0-9_]*=(?:\{[^}]*\}|\S*)\s+)+/;
  rest = rest.replace(envAssignment, '');

  const tokens = rest.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  const head = tokens[0] ?? '';
  if (!/^[a-z][\w.-]*$/.test(head)) return false;
  if (!tokens.every((token) => SHELL_SAFE_TOKEN.test(token))) return false;
  return binaryTerms().includes(head) || tokens.length > 2;
}

export function createTranslationUnit(
  source: string,
  context: TranslationUnitContext = {},
): TranslationUnit {
  const segments = segmentSource(source, context.protectedTerms ?? []);
  const hasText = segments.some((segment) => segment.kind === 'text' && /\p{L}/u.test(segment.value));
  const hasProtected = segments.some((segment) => segment.kind === 'protected');
  const kind: TranslationUnitKind =
    isLanguageSampleKey(context.key ?? '') ||
    looksLikeCommand(source) ||
    looksLikeHostPlaceholder(source) ||
    !hasText
      ? 'invariant'
      : hasProtected
        ? 'mixed'
        : 'prose';
  const key = context.key ?? '';

  return {
    key,
    source,
    kind,
    segments,
    fingerprint: fingerprint(key, kind, source),
  };
}

export function maskTranslationUnit(unit: TranslationUnit): MaskedTranslationUnit {
  const aliases = new Map<string, string>();
  let text = '';
  let protectedIndex = 0;
  for (const segment of unit.segments) {
    if (segment.kind === 'text') {
      text += segment.value;
      continue;
    }
    const alias = `ZXUNIT${protectedIndex}QX`;
    protectedIndex += 1;
    aliases.set(alias, segment.value);
    text += alias;
  }
  return { text, aliases };
}

export function restoreTranslationUnit(value: string, masked: MaskedTranslationUnit): string {
  let restored = value;
  for (const [alias, original] of masked.aliases) {
    restored = restored.split(alias).join(original);
  }
  return restored;
}

export function maskedAliasesPreserved(value: string, masked: MaskedTranslationUnit): boolean {
  for (const alias of masked.aliases.keys()) {
    if (!value.includes(alias)) return false;
  }
  return true;
}

export function protectedSegmentsPreserved(value: string, unit: TranslationUnit): boolean {
  return unit.segments
    .filter((segment): segment is TranslationProtectedSegment => segment.kind === 'protected')
    .every((segment) => value.includes(segment.value));
}

export function isInvariantUnit(unit: TranslationUnit): boolean {
  return unit.kind === 'invariant';
}

export function hasTranslatableProse(unit: TranslationUnit): boolean {
  return unit.kind === 'prose' || unit.kind === 'mixed';
}

/**
 * Short, unpunctuated labels are cognate-prone ("Status", "Proxy", "Login"),
 * so an exact match with English is not proof of bleed and is deferred to
 * adjudication. Anything longer or punctuated is real prose and must differ.
 */
/**
 * Established technical terms that are routinely left in English across many
 * locales. The list is semantic and locale-independent: a whole catalog entry
 * counts as a loanword only when it is nothing but one of these terms, so
 * ordinary prose that merely mentions them is still translated.
 */
const LOANWORD_PHRASES: readonly string[] = [
  'Agent2Agent JSON-RPC endpoint',
  'Auto-balance',
  'Auto-refresh',
  'Direct (native)',
  'Disclaimer',
  'Fail-safe baseline',
  'Health Check',
  'Logging',
  'Model Context Protocol over stdio',
  'Multi-turn',
  'Open Source',
  'OpenCode AI coding agent (Terminal)',
  'OpenAI-compatible chat endpoint (default).',
  'Proxy',
  'Proxy config',
  'Queue Timeout',
  'Retest authentication',
  'Self-signed',
  'Test combo',
  'Text to Speech',
  'Timeout',
  'Tool ID',
  'Tokens/min',
  'Window',
  'Zavorth Hub',
  'cache hit',
  'cache miss',
  'message/send ok.',
];

/**
 * True when the whole entry is a known loanword phrase rather than prose.
 * Leading list numbering ("6. Open Source"), trailing unit or parenthetical
 * suffixes ("Timeout (ms)") and a trailing bare number ("Tool ID 9") are
 * stripped before matching, so one entry covers the whole family. Matching is
 * case-insensitive because catalogs vary between "cache hit" and "Cache hit".
 */
function isLoanwordPhrase(source: string): boolean {
  const raw = source.trim();
  const normalized = (value: string) =>
    value
      .replace(/^\d+\s*[.)]\s*/, '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .replace(/\s+\d+$/, '')
      .trim()
      .toLowerCase();
  return LOANWORD_PHRASES.some((phrase) => {
    const candidate = phrase.toLowerCase();
    return raw.toLowerCase() === candidate || normalized(raw) === normalized(phrase);
  });
}

export function isAmbiguousLabel(unit: TranslationUnit): boolean {
  if (unit.kind === 'invariant') return false;
  if (isLoanwordPhrase(unit.source)) return true;
  if (hasIcuMessage(unit.source)) {
    // An ICU entry identical to English has either a borrowed branch body
    // ("account", "Proxy") or was never translated. Both need adjudication
    // rather than a blind rewrite, because the branch body may be correct.
    return true;
  }
  // Word/punctuation probes only see text segments — letters inside protected
  // placeholder names (e.g. `{ordinal}` in `{ordinal}[{risk}] {label} — ref
  // {ref}`) are not prose and must never push a template over the threshold.
  const probe = unit.segments
    .filter((segment) => segment.kind === 'text')
    .map((segment) => segment.value)
    .join(' ')
    .replace(/(?:\.{2,}|…|!)+$/u, '')
    .trim();
  if (/[.!?]/.test(probe)) return false;
  const words = probe.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return false;
  // Proper nouns and product names ("Cursor AI Code Editor", "Round Robin").
  if (words.every((word) => /\p{Lu}/u.test(word))) return true;
  // A single bare word is a cognate candidate ("Status", "Downloaded").
  if (unit.kind === 'prose') return words.length === 1;
  // Label templates such as "Proxy ({source}): {host}" read as one short label
  // once the protected tokens are excluded, so they stay deferrable.
  return words.length <= 3;
}
