#!/usr/bin/env node
/**
 * Phase 6 migration: move surface-authorial locale strings into the canonical
 * catalog directory as generated seed modules, so no authorial text lives
 * outside src/services/localization/catalogs.
 *
 * Sources migrated (one-shot; originals are removed after verification):
 * - agent/locales/{en,pt}.json
 *     -> src/services/localization/catalogs/surface/agentShellStrings.ts
 * - apps/zavorth-control-vite-shell/src/shell/locales/{en,pt}.ts
 *     -> src/services/localization/catalogs/surface/controlShellStrings.ts
 *
 * The CLI locale folder is NOT migrated: src/cli/locales/en.ts holds
 * English-only command aliases (not catalog text) and is renamed in place
 * instead (see the Phase 6 report). Desktop bundled locales and the vendored
 * absorbed products stay as documented exceptions (registry-consuming
 * bundles), and the gateway messages move under the canonical catalog via
 * git mv (content unchanged).
 *
 * Usage:
 *   node scripts/migrate-surface-strings-to-catalog.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SOURCES = {
  agentEn: path.join(ROOT, 'agent', 'locales', 'en.json'),
  agentPt: path.join(ROOT, 'agent', 'locales', 'pt.json'),
  shellEn: path.join(ROOT, 'apps', 'zavorth-control-vite-shell', 'src', 'shell', 'locales', 'en.ts'),
  shellPt: path.join(ROOT, 'apps', 'zavorth-control-vite-shell', 'src', 'shell', 'locales', 'pt.ts'),
};

const OUTPUT_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'surface');

function readJsonCatalog(filePath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`not a JSON object: ${filePath}`);
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'string') {
      throw new Error(`non-string entry "${key}" in ${filePath}`);
    }
  }
  return parsed;
}

function loadShellDictionaries() {
  // The shell sources are TypeScript modules. Transpile them with esbuild
  // (the repo's proven TS pipeline) and import the plain .mjs output with
  // node itself — no tsx involved.
  const outDir = path.join(ROOT, '.tmp', 'i18n-migrate-surface');
  fs.mkdirSync(outDir, { recursive: true });
  const outputs = {};
  for (const [name, source] of [
    ['en', SOURCES.shellEn],
    ['pt', SOURCES.shellPt],
  ]) {
    const outfile = path.join(outDir, `shell-${name}.mjs`);
    const result = spawnSync(
      process.execPath,
      [
        path.join(ROOT, 'node_modules', 'esbuild', 'bin', 'esbuild'),
        source,
        '--format=esm',
        `--outfile=${outfile}`,
        '--log-level=silent',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    if (result.status !== 0) {
      throw new Error(`esbuild failed for ${name}: ${(result.stderr || result.stdout || 'exit ' + result.status).slice(0, 300)}`);
    }
    outputs[name] = outfile;
  }
  const print = spawnSync(
    process.execPath,
    [
      '-e',
      "const { pathToFileURL } = require('node:url'); (async () => { const en = await import(pathToFileURL(process.env.I18N_MIGRATE_SHELL_EN).href); const pt = await import(pathToFileURL(process.env.I18N_MIGRATE_SHELL_PT).href); console.log(JSON.stringify({ en: en.shellDictionaryEn, pt: pt.shellDictionaryPt })); })()",
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_MIGRATE_SHELL_EN: outputs.en,
        I18N_MIGRATE_SHELL_PT: outputs.pt,
      },
    },
  );
  if (print.status !== 0) {
    throw new Error(`shell loader failed: ${(print.stderr || print.stdout).slice(0, 400)}`);
  }
  const parsed = JSON.parse(print.stdout);
  return { en: parsed.en, pt: parsed.pt };
}

function renderEntries(record) {
  const lines = [];
  for (const key of Object.keys(record).sort()) {
    lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(record[key])},`);
  }
  return lines.join('\n');
}

function writeSeed(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`  wrote ${path.relative(ROOT, filePath)}`);
}

function main() {
  const missing = Object.entries(SOURCES).filter(([, filePath]) => !fs.existsSync(filePath)).map(([name]) => name);
  if (missing.length === SOURCES.length) {
    console.log('migrate-surface-strings-to-catalog: all sources already migrated; nothing to do.');
    return;
  }
  if (missing.length > 0) {
    console.error(`migrate-surface-strings-to-catalog: partially missing sources: ${missing.join(', ')}`);
    console.error('Restore the sources or remove the stale outputs, then rerun.');
    process.exit(1);
  }

  console.log('migrate-surface-strings-to-catalog: generating canonical surface seeds');

  const agentEn = readJsonCatalog(SOURCES.agentEn);
  const agentPt = readJsonCatalog(SOURCES.agentPt);
  const shell = loadShellDictionaries();

  const agentSeed = `/**
 * Agent-shell surface strings owned by the canonical catalog (Phase 6
 * migration). Generated by scripts/migrate-surface-strings-to-catalog.mjs
 * from agent/locales/{en,pt}.json (removed after migration). Flat key
 * dictionaries; the agent shell engine (agent/src/i18n.ts) loads these as
 * base dictionaries and overlays runtime-learned translations from the
 * machine-local agent-shell cache (~/.zavorth/locales/agent-shell/).
 */

/** English agent-shell strings (authorial source). */
export const agentShellEn: Readonly<Record<string, string>> = {
${renderEntries(agentEn)}
};

/** Portuguese agent-shell strings. */
export const agentShellPt: Readonly<Record<string, string>> = {
${renderEntries(agentPt)}
};
`;
  writeSeed(path.join(OUTPUT_DIR, 'agentShellStrings.ts'), agentSeed);

  const shellSeed = `/**
 * Control-shell surface strings owned by the canonical catalog (Phase 6
 * migration). Generated by scripts/migrate-surface-strings-to-catalog.mjs
 * from apps/zavorth-control-vite-shell/src/shell/locales/{en,pt}.ts (removed
 * after migration). Flat dotted-key dictionaries; the control shell layers
 * them over builtin catalogs at runtime (see the shell locales index).
 */

/** English control-shell strings (authorial source). */
export const controlShellEn = {
${renderEntries(shell.en)}
} as const;

/** Portuguese control-shell strings. */
export const controlShellPt: Record<ShellDictionaryKey, string> = {
${renderEntries(shell.pt)}
};

export type ShellDictionaryKey = keyof typeof controlShellEn;
`;
  writeSeed(path.join(OUTPUT_DIR, 'controlShellStrings.ts'), shellSeed);

  const indexSeed = `/**
 * Canonical surface-string seeds (Phase 6): surface-authorial text moved
 * under the canonical catalog by
 * scripts/migrate-surface-strings-to-catalog.mjs.
 */
export * from '../src/i18n/catalogs/surface/agentShellStrings.ts.js';
export * from '../src/i18n/catalogs/surface/controlShellStrings.ts.js';
`;
  writeSeed(path.join(OUTPUT_DIR, 'index.ts'), indexSeed);

  console.log('done. Verify the seeds, rewire the loaders, then remove the original files.');
}

main();
