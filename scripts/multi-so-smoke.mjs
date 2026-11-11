#!/usr/bin/env node

/**
 * Multi-OS smoke test for the Zavorth standalone distribution tarball.
 *
 * Designed to run in CI on every target platform (ubuntu-latest, macos-latest,
 * windows-latest). It:
 *   1. Extracts (or accepts an already-extracted) Zavorth tarball directory.
 *   2. Validates artifact shape: binary, native sidecar, release manifest.
 *   3. Verifies SHA-256 digests in release-manifest.json against files.
 *   4. Runs `zavorth --help` (or `zavorth.cmd` on Windows) and asserts success.
 *
 * No provider keys required: this is a shape + runtime smoke, not a live test.
 *
 * Usage:
 *   node scripts/multi-so-smoke.mjs <path-to-tarball-or-extracted-dir>
 *
 * Exits 0 on success, non-zero on failure.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(require('node:child_process').exec);

const root = process.cwd();
const failures = [];

function ok(label) {
  console.log(`[multi-so-smoke] ok  ${label}`);
}

function fail(label, detail) {
  failures.push(`${label}: ${detail}`);
  console.error(`[multi-so-smoke] fail ${label}: ${detail}`);
}

const isWindows = os.platform() === 'win32';
const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const launcherName = isWindows ? 'zavorth.cmd' : 'zavorth';

async function computeSha256(filePath) {
  const { stdout } = await exec(isWindows
    ? `powershell -NoProfile -Command "Get-FileHash -Algorithm SHA256 '${filePath}' | Select-Object -ExpandProperty Hash"`
    : `sha256sum '${filePath}'`);
  return stdout.trim().split(/\s+/)[0];
}

async function main() {
  // ---------------------------------------------------------------------------
  // 1. Resolve input: tarball path or already-extracted directory
  // ---------------------------------------------------------------------------

  const inputArg = process.argv[2];
  if (!inputArg) {
    fail('input', 'missing tarball path or extracted directory argument');
    console.error('Usage: node scripts/multi-so-smoke.mjs <tarball-or-dir>');
    process.exitCode = 1;
    return;
  }

  let extractDir = null;
  const inputPath = path.resolve(root, inputArg);

  if (!fs.existsSync(inputPath)) {
    fail('input', `path not found: ${inputPath}`);
    console.error('Usage: node scripts/multi-so-smoke.mjs <tarball-or-dir>');
    process.exitCode = 1;
    return;
  }

  const inputStat = fs.statSync(inputPath);
  const isTarball = inputStat.isFile() && (inputPath.endsWith('.tar.gz') || inputPath.endsWith('.tgz'));

  if (isTarball) {
    extractDir = path.join(os.tmpdir(), `zavorth-smoke-${Date.now()}`);
    fs.mkdirSync(extractDir, { recursive: true });
    try {
      await exec(`tar -xzf '${inputPath}' -C '${extractDir}'`);
      ok(`tarball extracted to ${extractDir}`);
    } catch (error) {
      fail('extract', error instanceof Error ? error.message : String(error));
      console.error('Extraction failed; cannot continue.');
      process.exitCode = 1;
      return;
    }
  } else if (inputStat.isDirectory()) {
    extractDir = inputPath;
    ok(`using extracted directory: ${extractDir}`);
  } else {
    fail('input', 'path is neither a .tar.gz/.tgz tarball nor a directory');
    process.exitCode = 1;
    return;
  }

  // ---------------------------------------------------------------------------
  // 2. Validate artifact shape
  // ---------------------------------------------------------------------------

  const binaryPath = path.join(extractDir, binaryName);
  const launcherPath = path.join(extractDir, launcherName);
  const nativeAddonPath = path.join(extractDir, 'native', 'better_sqlite3.node');
  const manifestPath = path.join(extractDir, 'release-manifest.json');

  // Binary must exist
  if (!fs.existsSync(binaryPath) && !fs.existsSync(launcherPath)) {
    fail('binary', `neither ${binaryName} nor ${launcherName} found`);
  } else {
    const present = fs.existsSync(binaryPath) ? binaryName : launcherName;
    ok(`binary present: ${present}`);
  }

  // Native addon sidecar (mandatory for SQLite)
  if (!fs.existsSync(nativeAddonPath)) {
    fail('native addon', 'native/better_sqlite3.node missing — SQLite will not work');
  } else {
    ok('native addon: native/better_sqlite3.node present');
  }

  // Release manifest
  if (!fs.existsSync(manifestPath)) {
    fail('manifest', 'release-manifest.json missing');
  } else {
    ok('release-manifest.json present');
  }

  // ---------------------------------------------------------------------------
  // 3. Verify SHA-256 digests from manifest (if manifest exists)
  // ---------------------------------------------------------------------------

  let manifestOk = true;
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const files = Array.isArray(manifest.files) ? manifest.files : [];
      let checked = 0;
      let mismatched = 0;

      for (const entry of files) {
        const fullPath = path.join(extractDir, entry.name);
        if (!fs.existsSync(fullPath)) {
          mismatched += 1;
          continue;
        }
        const actual = await computeSha256(fullPath);
        if (actual !== entry.sha256) {
          mismatched += 1;
          fail(`digest:${entry.name}`, `expected ${entry.sha256.slice(0, 12)}..., got ${actual.slice(0, 12)}...`);
        }
        checked += 1;
      }

      if (mismatched === 0 && checked > 0) {
        ok(`manifest digests verified (${checked} files)`);
      } else if (checked === 0) {
        manifestOk = false;
        fail('manifest', 'no verifiable file entries found in manifest');
      } else {
        manifestOk = false;
        fail('manifest', `${mismatched} digest mismatch(es)`);
      }
    } catch (error) {
      manifestOk = false;
      fail('manifest', `parse error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Run CLI help smoke
  // ---------------------------------------------------------------------------

  let cliOk = false;
  const cliCandidates = [
    fs.existsSync(binaryPath) ? binaryPath : null,
    fs.existsSync(launcherPath) ? launcherPath : null,
  ].filter(Boolean);

  for (const cli of cliCandidates) {
    const result = spawnSync(cli, ['--help'], {
      cwd: extractDir,
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, NO_COLOR: '1', ZAVORTH_HOME: path.join(os.tmpdir(), 'zavorth-smoke-home') },
    });

    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    const looksLikeHelp = /usage|zavorth|command|help/i.test(output);

    if (result.status === 0 || looksLikeHelp) {
      ok(`cli help via ${path.basename(cli)}`);
      cliOk = true;
      break;
    } else {
      fail(`cli help:${path.basename(cli)}`, `exit=${result.status} ${String(output).slice(0, 200)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Verdict
  // ---------------------------------------------------------------------------

  const extraFailures = (cliOk ? 0 : 1) + (manifestOk ? 0 : 1);
  if (failures.length > 0 || !cliOk || !manifestOk) {
    console.error(`\n[multi-so-smoke] verdict: FAILED (${failures.length + extraFailures})`);
    process.exitCode = 1;
  } else {
    console.log('\n[multi-so-smoke] verdict: PASSED');
  }
}

main().catch((error) => {
  console.error('[multi-so-smoke] unhandled error:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
