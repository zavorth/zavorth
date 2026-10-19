'use strict';

/**
 * Native bin-layer i18n resolver (offline-first).
 *
 * Serves product chrome from the generated bin/lib/i18n-strings.json table
 * (produced by scripts/generate-bin-i18n-table.ts from the catalog native
 * sections). Locale follows the env ladder used across the runtime
 * (ZAVORTH_LANG -> LC_ALL -> LC_MESSAGES -> LANG -> LANGUAGE), resolved to
 * the base tag the catalogs carry. Missing keys or locales fall back to
 * English, then to the key itself — the bin never crashes on i18n.
 */

const fs = require('node:fs');
const path = require('node:path');

const TABLE_PATH = path.join(__dirname, 'i18n-strings.json');

let table = {};
try {
  table = JSON.parse(fs.readFileSync(TABLE_PATH, 'utf8'));
} catch {
  table = {};
}

const LOCALE_ENV_PRIORITY = [
  'ZAVORTH_LANG',
  'LC_ALL',
  'LC_MESSAGES',
  'LANG',
  'LANGUAGE',
];

/** Resolves the base locale tag the catalogs carry from the env ladder. */
function resolveNativeLocale(env = process.env) {
  for (const key of LOCALE_ENV_PRIORITY) {
    const raw = env[key];
    if (!raw || !String(raw).trim()) continue;
    const tag = String(raw).trim().toLowerCase().split('.')[0].replaceAll('_', '-');
    const base = tag.split('-')[0];
    if (base === 'zh' && /hant|tw|hk|mo/.test(tag)) return 'zh-hant';
    return base;
  }
  return 'en';
}

const locale = resolveNativeLocale();

/**
 * @param {string} key native section key
 * @param {Record<string, string | number>} [vars] interpolation values for {name} placeholders
 * @returns {string}
 */
function tNative(key, vars) {
  const entry = table[key];
  if (!entry) return key;
  const value = entry[locale] || entry.en;
  if (!value) return key;
  if (vars) {
    return value.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  }
  return value;
}

const INTENT_KEY_PREFIX = 'command.intent.';

/**
 * Natural-language command vocabulary for the active locale, layered over the
 * English base. Each word maps to a root (and optional subcommand).
 * @returns {{ word: string, root: string, sub?: string }[]}
 */
function nativeIntentEntries() {
  const entries = [];
  for (const [key, byLocale] of Object.entries(table)) {
    if (!key.startsWith(INTENT_KEY_PREFIX)) continue;
    const value = (byLocale && (byLocale[locale] || byLocale.en)) || '';
    if (!value) continue;
    const parts = String(value).trim().split(/\s+/).filter(Boolean);
    if (!parts[0]) continue;
    const word = key.slice(INTENT_KEY_PREFIX.length);
    entries.push(parts[1] ? { word, root: parts[0], sub: parts[1] } : { word, root: parts[0] });
  }
  return entries;
}

function intentResult(entry, source) {
  return entry.sub ? { root: entry.root, sub: entry.sub, source } : { root: entry.root, source };
}

/**
 * Conservative zero-effort resolution for the bin: exact vocabulary match,
 * then a unique or agreeing prefix. Typos stay a TUI nicety — the bin refuses
 * ambiguity rather than guessing.
 * @param {string} input
 * @returns {{ root: string, sub?: string, source: 'natural' | 'fuzzy' } | null}
 */
function resolveNativeIntent(input) {
  const token = String(input || '').trim().toLowerCase();
  if (!token) return null;
  const vocab = nativeIntentEntries();
  const exact = vocab.find((entry) => entry.word === token);
  if (exact) return intentResult(exact, 'natural');
  const prefixed = vocab.filter((entry) => entry.word.startsWith(token));
  if (prefixed.length === 1) return intentResult(prefixed[0], 'fuzzy');
  if (prefixed.length > 1
    && prefixed.every((entry) => entry.root === prefixed[0].root && entry.sub === prefixed[0].sub)) {
    return intentResult(prefixed[0], 'fuzzy');
  }
  return null;
}

module.exports = { tNative, resolveNativeLocale, getNativeLocale: () => locale, nativeIntentEntries, resolveNativeIntent };
