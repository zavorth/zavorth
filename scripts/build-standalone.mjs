#!/usr/bin/env node

/**
 * Unified Standalone Build & Distribution Pipeline.
 *
 * Produces a self-contained release distribution in `dist-standalone/`:
 *   1. Bundles dist/src/zavorth-cli.js into dist-standalone/zavorth-bundle.cjs via esbuild.
 *   2. Copies the platform-specific better_sqlite3.node native addon sidecar.
 *   3. Emits OS-tailored standalone launchers (zavorth.cmd and zavorth).
 *   4. Packages runtime executable (zavorth.exe or zavorth).
 *   5. Generates cryptographic release-manifest.json (SHA256 digests).
 *   6. Executes automated self-contained verification smoke test.
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { providerRuntimeConfigTransformPlugin } from './provider-runtime-config-transform.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distStandalone = path.join(projectRoot, 'dist-standalone');
const bundlePath = path.join(distStandalone, 'zavorth-bundle.cjs');
const isWindows = os.platform() === 'win32';
const isMac = os.platform() === 'darwin';
const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const binaryPath = path.join(distStandalone, binaryName);
const windowsLauncherPath = path.join(distStandalone, 'zavorth.cmd');
const posixLauncherPath = path.join(distStandalone, 'zavorth');
const manifestPath = path.join(distStandalone, 'release-manifest.json');

function log(msg) {
  process.stdout.write(`[build-standalone] ${msg}\n`);
}

function fail(msg) {
  process.stderr.write(`[build-standalone] ERROR: ${msg}\n`);
  process.exit(1);
}

function computeFileSha256(filePath) {
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function getPackageVersion() {
  const pkgJsonPath = path.join(projectRoot, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      return parsed.version || '2.0.0';
    } catch {
      return '2.0.0';
    }
  }
  return '2.0.0';
}

function cleanTransientArtifacts() {
  if (!fs.existsSync(distStandalone)) {
    return;
  }
  for (const entry of fs.readdirSync(distStandalone)) {
    if (entry.includes('.tmp') || entry.includes('.old-')) {
      try {
        fs.rmSync(path.join(distStandalone, entry), { recursive: true, force: true });
      } catch {
        // Ignore if still releasing
      }
    }
  }
}

function preflight() {
  const nodeVersion = process.versions.node.split('.').map(Number);
  if (nodeVersion[0] < 20) {
    fail(`Node >= 20 required. Detected: ${process.version}`);
  }

  const cliEntry = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  if (!fs.existsSync(cliEntry)) {
    fail('dist/src/zavorth-cli.js not found. Run compilation first.');
  }

  cleanTransientArtifacts();
  log(`Preflight passed on Node ${process.version} (${os.platform()}-${os.arch()}).`);
}

async function bundleApplication() {
  log('Bundling application with esbuild...');
  fs.mkdirSync(distStandalone, { recursive: true });

  const externalList = [
    'better-sqlite3',
    'better-sqlite3-multiple-ciphers',
    'node-gyp',
    'fsevents',
    'readline/promises',
    'playwright-core',
    'chromium-bidi/*',
    '@sendgrid/mail',
    '@aws-sdk/client-ses',
    '@aws-sdk/*',
    'auth0',
    '../../../../adapters/codex/index.js',
    '@zavorth/services/*',
    '@zavorth/runtime/*',
    '@zavorth/runtime/actions/*',
    '@zavorth/security/*',
    './privacy/PrivacyRedactor.js',
    './ToolGroupCatalog.js',
    '../../../domain/commands/UniversalCommandRegistry.js',
    '../../../services/LocalEmbeddingService.js',
    '../../../../domain/commands/index.js',
    '../../../../domain/commands/CommandToToolAdapter.js',
    '../../../providers/infrastructure/adapters/AdapterRegistry.js',
    '../../../providers/infrastructure/adapters/GoogleGenAiAdapter.js',
    '../../adapters/documents/UniversalDocumentExtractionAdapter.ts',
    '../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts',
  ];

  const runtimeStubPath = path.join(__dirname, 'runtime-stub.mjs');
  const tempBundlePath = path.join(distStandalone, `zavorth-bundle-${Date.now()}.cjs.tmp`);

  try {
    await esbuild.build({
      entryPoints: [path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js')],
      bundle: true,
      platform: 'node',
      outfile: tempBundlePath,
      format: 'cjs',
      target: 'node20',
      external: externalList,
      plugins: [providerRuntimeConfigTransformPlugin],
      inject: fs.existsSync(runtimeStubPath) ? [runtimeStubPath] : [],
      logLevel: 'warning',
    });

    if (fs.existsSync(bundlePath)) {
      try {
        fs.unlinkSync(bundlePath);
      } catch {
        const oldBackup = path.join(distStandalone, `zavorth-bundle.old-${Date.now()}`);
        fs.renameSync(bundlePath, oldBackup);
      }
    }

    fs.renameSync(tempBundlePath, bundlePath);
  } catch (err) {
    fail(`Bundle creation failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  const bundleSize = fs.statSync(bundlePath).size;
  log(`Bundle generated successfully: ${(bundleSize / (1024 * 1024)).toFixed(2)} MB`);
}

function copyNativeAddon() {
  log('Locating better-sqlite3 native addon...');
  const candidates = [
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node'),
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds', `${os.platform()}-${os.arch()}`, 'better_sqlite3.node'),
  ];

  const prebuildsDir = path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds');
  if (fs.existsSync(prebuildsDir)) {
    for (const dir of fs.readdirSync(prebuildsDir)) {
      const fullDir = path.join(prebuildsDir, dir);
      if (fs.statSync(fullDir).isDirectory()) {
        for (const file of fs.readdirSync(fullDir)) {
          if (file.endsWith('.node')) {
            candidates.push(path.join(fullDir, file));
          }
        }
      }
    }
  }

  let foundAddon = null;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      foundAddon = candidate;
      break;
    }
  }

  if (!foundAddon) {
    fail('Could not locate better_sqlite3.node native addon.');
  }

  const targetDir = path.join(distStandalone, 'native');
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(targetDir, 'better_sqlite3.node');
  fs.copyFileSync(foundAddon, targetFile);
  log(`Native addon staged at: ${path.relative(projectRoot, targetFile)}`);
}

function emitLaunchers() {
  log('Generating launch scripts with self-contained runtime resolution...');

  // Windows Command Launcher
  const windowsLauncher = `@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%native"

:: Set default ZAVORTH_HOME to user profile if not explicitly defined
if not defined ZAVORTH_HOME (
    set "ZAVORTH_HOME=%USERPROFILE%\\.zavorth"
)

:: Ensure native addon is discoverable on NODE_PATH
set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%NODE_PATH%"

:: Prefer local standalone binary if present
if exist "%SCRIPT_DIR%zavorth.exe" (
    "%SCRIPT_DIR%zavorth.exe" "%SCRIPT_DIR%zavorth-bundle.cjs" %*
) else (
    node "%SCRIPT_DIR%zavorth-bundle.cjs" %*
)
`;
  fs.writeFileSync(windowsLauncherPath, windowsLauncher, 'utf8');

  // POSIX Shell Launcher
  const posixLauncher = `#!/bin/sh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NATIVE_DIR="$SCRIPT_DIR/native"

if [ -z "$ZAVORTH_HOME" ]; then
    export ZAVORTH_HOME="$HOME/.zavorth"
fi

export NODE_PATH="$SCRIPT_DIR:$NATIVE_DIR:$NODE_PATH"

if [ -x "$SCRIPT_DIR/zavorth" ] && [ -f "$SCRIPT_DIR/zavorth" ]; then
    exec "$SCRIPT_DIR/zavorth" "$SCRIPT_DIR/zavorth-bundle.cjs" "$@"
else
    exec node "$SCRIPT_DIR/zavorth-bundle.cjs" "$@"
fi
`;
  fs.writeFileSync(posixLauncherPath, posixLauncher, 'utf8');
  try {
    fs.chmodSync(posixLauncherPath, 0o755);
  } catch {
    // Ignore permissions failure on Windows filesystems
  }

  log('Launchers written (zavorth.cmd, zavorth).');
}

function copyRuntimeBinary() {
  log('Copying runtime executable to standalone distribution...');
  const tempBinaryPath = path.join(distStandalone, `${binaryName}.tmp`);
  fs.copyFileSync(process.execPath, tempBinaryPath);
  try {
    fs.chmodSync(tempBinaryPath, 0o755);
  } catch {
    // Ignore permissions failure on Windows
  }

  if (isMac) {
    spawnSync('codesign', ['--remove-signature', tempBinaryPath], { stdio: 'pipe' });
  }

  if (fs.existsSync(binaryPath)) {
    try {
      fs.unlinkSync(binaryPath);
    } catch {
      const oldBinary = path.join(distStandalone, `${binaryName}.old-${Date.now()}`);
      fs.renameSync(binaryPath, oldBinary);
    }
  }

  fs.renameSync(tempBinaryPath, binaryPath);
  log(`Runtime binary copied: ${path.relative(projectRoot, binaryPath)}`);
}

function generateReleaseManifest() {
  log('Generating release manifest with SHA256 integrity digests...');
  cleanTransientArtifacts();
  const files = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir)) {
      if (entry === 'release-manifest.json' || entry.includes('.old-') || entry.includes('.tmp')) {
        continue;
      }
      const full = path.join(dir, entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(full);
      } else if (stat.isFile()) {
        const rel = path.relative(distStandalone, full).replace(/\\/g, '/');
        files.push({
          name: rel,
          size: stat.size,
          sha256: computeFileSha256(full),
        });
      }
    }
  }

  walk(distStandalone);
  files.sort((a, b) => a.name.localeCompare(b.name));

  const manifest = {
    version: getPackageVersion(),
    buildTimestamp: new Date().toISOString(),
    platform: os.platform(),
    arch: os.arch(),
    files,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  log(`Release manifest emitted: ${files.length} artifacts cataloged.`);
}

function verifyStandaloneDistribution() {
  log('Executing standalone offline verification...');

  if (!fs.existsSync(bundlePath)) {
    fail('Verification failed: zavorth-bundle.cjs is missing.');
  }

  const nativeAddonPath = path.join(distStandalone, 'native', 'better_sqlite3.node');
  if (!fs.existsSync(nativeAddonPath)) {
    fail('Verification failed: native/better_sqlite3.node is missing.');
  }

  if (!fs.existsSync(manifestPath)) {
    fail('Verification failed: release-manifest.json is missing.');
  }

  const isolatedEnv = {
    ...process.env,
    NODE_PATH: `${distStandalone}${path.delimiter}${path.join(distStandalone, 'native')}`,
  };

  const testRun = spawnSync(process.execPath, [bundlePath, '--help'], {
    env: isolatedEnv,
    encoding: 'utf8',
    timeout: 60000,
  });

  if (testRun.status !== 0) {
    const errorDetails = testRun.error ? testRun.error.message : (testRun.stderr || testRun.stdout);
    fail(`Standalone smoke test failed with code ${testRun.status}: ${errorDetails}`);
  }

  log('Standalone offline verification passed successfully.');
}

function printSummary() {
  const bundleSize = (fs.statSync(bundlePath).size / (1024 * 1024)).toFixed(2);
  const addonSize = (fs.statSync(path.join(distStandalone, 'native', 'better_sqlite3.node')).size / (1024 * 1024)).toFixed(2);

  process.stdout.write('\n');
  process.stdout.write('============================================\n');
  process.stdout.write('   Zavorth Standalone Build Complete        \n');
  process.stdout.write('============================================\n');
  process.stdout.write(`  Target:       ${distStandalone}\n`);
  process.stdout.write(`  Bundle:       ${bundleSize} MB\n`);
  process.stdout.write(`  Native addon: ${addonSize} MB\n`);
  process.stdout.write(`  Manifest:     release-manifest.json (SHA256)\n`);
  process.stdout.write(`  Verification: ${isWindows ? '.\\dist-standalone\\zavorth.cmd' : './dist-standalone/zavorth'} --help\n`);
  process.stdout.write('============================================\n\n');
}

async function main() {
  preflight();
  await bundleApplication();
  copyNativeAddon();
  emitLaunchers();
  copyRuntimeBinary();
  generateReleaseManifest();
  verifyStandaloneDistribution();
  printSummary();
}

main().catch((err) => {
  fail(`Unhandled build failure: ${err instanceof Error ? err.stack : String(err)}`);
});
