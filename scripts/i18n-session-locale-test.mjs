#!/usr/bin/env node
/**
 * Session-locale gate (checklist §8 row 10).
 *
 * Hermetic functional self-test of the session-locale system (Phase 7):
 * per-session isolation, sliding TTL expiry, web (sessionStorage) and
 * process-local (Node) backends, detector precedence (explicit > session >
 * cookie/header/env), the preference-service resolution ladder (session
 * first, never persisted), and the shell surface switch.
 *
 * Usage:
 *   node scripts/i18n-session-locale-test.mjs
 *   node scripts/i18n-session-locale-test.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MODULES = {
  session: path.join(ROOT, 'src', 'services', 'localization', 'session-locale.ts'),
  detector: path.join(ROOT, 'src', 'i18n', 'localeDetector.ts'),
  preferences: path.join(ROOT, 'src', 'services', 'localization', 'ZavorthUserLocalePreferenceService.ts'),
  shell: path.join(ROOT, 'apps', 'zavorth-control-vite-shell', 'src', 'shell', 'locales', 'index.ts'),
};

const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-session-locale-test');

const wantJson = process.argv.includes('--json');

function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'session-locale-checker.mjs');
  const checker = [
    "import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const {",
    "  InMemorySessionLocaleStore,",
    "  WebSessionLocaleStore,",
    "  createSessionLocaleStore,",
    "  configureSessionLocaleStore,",
    "  getSessionLocale,",
    "  setSessionLocale,",
    "  clearSessionLocale,",
    "  pruneExpiredSessionLocales,",
    "} = await import(pathToFileURL(process.env.I18N_SL_SESSION_MODULE).href);",
    "const { resolveLocale } = await import(pathToFileURL(process.env.I18N_SL_DETECTOR_MODULE).href);",
    "const { ZavorthUserLocalePreferenceService } = await import(pathToFileURL(process.env.I18N_SL_PREFERENCES_MODULE).href);",
    "const shell = await import(pathToFileURL(process.env.I18N_SL_SHELL_MODULE).href);",
    "const failures = [];",
    "const expect = (condition, message) => { if (!condition) failures.push(message); };",
    "",
    "// 1. Process-local store: roundtrip, trimming, isolation, clear.",
    "const clock = { value: 1_000_000 };",
    "const store = new InMemorySessionLocaleStore({ now: () => clock.value, ttlMs: 1000 });",
    "store.set('user-a', '  pt ')",
    "expect(store.get('user-a') === 'pt', 'set/get must trim the locale');",
    "expect(store.get('user-b') === null, 'sessions must be isolated on read');",
    "store.set('user-b', 'es');",
    "expect(store.get('user-a') === 'pt' && store.get('user-b') === 'es', 'concurrent sessions must not bleed');",
    "store.clear('user-a');",
    "expect(store.get('user-a') === null && store.get('user-b') === 'es', 'clear must be session-scoped');",
    "",
    "// 2. Sliding TTL expiry and prune.",
    "clock.value += 1_500;",
    "expect(store.get('user-b') === null, 'expired session must read as absent');",
    "store.set('user-c', 'fr');",
    "clock.value += 800;",
    "expect(store.get('user-c') === 'fr', 'active session must survive inside the window');",
    "clock.value += 800;",
    "expect(store.get('user-c') === 'fr', 'sliding expiry must extend on read');",
    "clock.value += 1_500;",
    "store.set('user-d', 'de');",
    "expect(store.pruneExpired() === 1, 'prune must remove exactly the expired sessions');",
    "expect(store.activeSessionIds().join(',') === 'user-d', 'active sessions must exclude expired ones');",
    "",
    "// 3. Web backend against a sessionStorage shim: envelope, isolation, expiry.",
    "const backing = new Map();",
    "globalThis.sessionStorage = {",
    "  getItem: (k) => (backing.has(k) ? backing.get(k) : null),",
    "  setItem: (k, v) => { backing.set(k, String(v)); },",
    "  removeItem: (k) => { backing.delete(k); },",
    "  key: (i) => Array.from(backing.keys())[i] ?? null,",
    "  get length() { return backing.size; },",
    "};",
    "const webClock = { value: 5_000_000 };",
    "const web = new WebSessionLocaleStore({ now: () => webClock.value, ttlMs: 1000 });",
    "web.set('tab-1', 'pt');",
    "web.set('tab-2', 'es');",
    "expect(web.get('tab-1') === 'pt' && web.get('tab-2') === 'es', 'web store must isolate sessions by key');",
    "webClock.value += 1_500;",
    "expect(web.get('tab-1') === null, 'expired web session must drop on read');",
    "web.set('tab-2', 'es');",
    "expect(web.get('tab-2') === 'es', 'unexpired web session must survive');",
    "web.clear('tab-2');",
    "expect(web.get('tab-2') === null, 'web clear must remove the entry');",
    "delete globalThis.sessionStorage;",
    "",
    "// 4. Convenience API over a configured default store.",
    "configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));",
    "setSessionLocale('pt');",
    "expect(getSessionLocale() === 'pt', 'default-session convenience roundtrip failed');",
    "setSessionLocale('es', 'user-x');",
    "expect(getSessionLocale('user-x') === 'es' && getSessionLocale() === 'pt', 'named sessions must stay isolated');",
    "clearSessionLocale();",
    "expect(getSessionLocale() === null, 'clear must empty the default session');",
    "",
    "// 5. Preference service: session first, persisted store untouched by session ops.",
    "const prefDir = mkdtempSync(join(tmpdir(), 'zavorth-session-locale-prefs-'));",
    "try {",
    "  const preferences = new ZavorthUserLocalePreferenceService({ storageDir: prefDir });",
    "  setSessionLocale('pt', 'user-a');",
    "  expect(await preferences.resolveUserLocale('user-a') === 'pt', 'session override must win for its session');",
    "  expect(await preferences.resolveUserLocale('user-b', 'es') === 'es', 'other users must resolve independently');",
    "  const prefFile = join(prefDir, 'user-locales.json');",
    "  expect(existsSync(prefFile), 'learning must persist the signal preference');",
    "  const persisted = JSON.parse(readFileSync(prefFile, 'utf8'));",
    "  expect(!('user-a' in persisted), 'session overrides must never be persisted');",
    "  expect(persisted['user-b'] === 'es', 'the learned preference must be stored for its user');",
    "  clearSessionLocale('user-a');",
    "  expect(await preferences.resolveUserLocale('user-a', 'es') === 'es', 'cleared session must fall through to the signal ladder');",
    "  setSessionLocale('xx-not-a-locale', 'user-c');",
    "  expect(await preferences.resolveUserLocale('user-c', 'es') === 'es', 'invalid session tags must be skipped');",
    "} finally {",
    "  rmSync(prefDir, { recursive: true, force: true });",
    "}",
    "",
    "// 6. Facade detector precedence: explicit > session > cookie/header/env.",
    "configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));",
    "setSessionLocale('pt');",
    "expect(resolveLocale({ cookie: 'fr', env: { LANG: 'de_DE.UTF-8' } }) === 'pt', 'session must outrank cookie/header/env');",
    "expect(resolveLocale({ explicitLocale: 'de', cookie: 'fr' }) === 'de', 'explicit per-call must outrank the session');",
    "clearSessionLocale();",
    "expect(resolveLocale({ cookie: 'fr', env: { LANG: 'de_DE.UTF-8' } }) === 'fr', 'cleared session must fall back to the cookie');",
    "",
    "// 7. Shell surface: session-first detection with registry-validated setters.",
    "configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));",
    "expect(shell.detectShellLocaleTag() === 'en', 'shell must detect en without overrides in node');",
    "shell.setShellSessionLocale('xx-not-a-locale');",
    "expect(shell.detectShellLocaleTag() === 'en', 'invalid shell session tags must be rejected');",
    "shell.setShellSessionLocale('pt');",
    "expect(shell.detectShellLocaleTag() === 'pt', 'shell session override must take effect immediately');",
    "shell.clearShellSessionLocale();",
    "expect(shell.detectShellLocaleTag() === 'en', 'shell must fall back after clearing the session override');",
    "",
    "console.log(JSON.stringify({ failures }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function runChecker(checkerPath) {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_SL_SESSION_MODULE: MODULES.session,
        I18N_SL_DETECTOR_MODULE: MODULES.detector,
        I18N_SL_PREFERENCES_MODULE: MODULES.preferences,
        I18N_SL_SHELL_MODULE: MODULES.shell,
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 600);
    return { ok: false, error: detail };
  }
  try {
    return { ok: true, report: JSON.parse(result.stdout) };
  } catch (err) {
    return { ok: false, error: `checker report parse failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function main() {
  const failures = [];
  const checkerResult = runChecker(ensureChecker());
  if (!checkerResult.ok) {
    failures.push(`selftest could not run: ${checkerResult.error}`);
  } else {
    failures.push(...(checkerResult.report.failures ?? []));
  }

  const ok = failures.length === 0;
  const summary = {
    ok,
    failureCount: failures.length,
    failures: failures.slice(0, 50),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:session-locale-test — session-scoped locale overrides');
    console.log(`  scenarios: store isolation, sliding TTL, web + node backends, detector precedence,`);
    console.log('             preference ladder (session first, never persisted), shell switch');
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
