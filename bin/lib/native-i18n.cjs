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

module.exports = { tNative, resolveNativeLocale, getNativeLocale: () => locale };
