#!/usr/bin/env node

/**
 * zavorth-compile.mjs — Standalone distribution compilation script (sidecar approach).
 *
 * This creates a self-contained distribution that works with a sidecar native addon folder.
 * Uses regular Node.js (not SEA) for maximum compatibility with native addons.
 *
 * Pipeline:
 *   1. esbuild bundles dist/src/zavorth-cli.js → dist-standalone/zavorth-bundle.cjs
 *   2. Copy platform-specific better_sqlite3.node sidecar
 *   3. Create a smart launcher that copies native addon to bindings search path
 *   4. Package everything into a distributable folder
 *
 * Requires Node >= 20. Run with: node scripts/zavorth-compile.mjs
 */

import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { providerRuntimeConfigTransformPlugin } from './provider-runtime-config-transform.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distStandalone = path.join(projectRoot, 'dist-standalone');
const bundlePath = path.join(distStandalone, 'zavorth-bundle.cjs');
const isWindows = os.platform() === 'win32';
const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const binaryPath = path.join(distStandalone, binaryName);
const launcherPath = path.join(distStandalone, isWindows ? 'zavorth.cmd' : 'zavorth');

const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

function log(msg) {
  console.log(`${CYAN}[compile]${RESET} ${msg}`);
}

function success(msg) {
  console.log(`${GREEN}✅ ${msg}${RESET}`);
}

function fail(msg) {
  console.error(`${RED}❌ ${msg}${RESET}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Step 0: Preflight checks
// ---------------------------------------------------------------------------
function preflight() {
  const nodeVersion = process.versions.node.split('.').map(Number);
  if (nodeVersion[0] < 20) {
    fail(`Node >= 20 required. Found: ${process.version}`);
  }

  const cliEntry = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  if (!fs.existsSync(cliEntry)) {
    fail('dist/src/zavorth-cli.js not found. Run `npm run build` first.');
  }

  const esbuildBin = path.join(projectRoot, 'node_modules', 'esbuild', 'bin', 'esbuild');
  if (!fs.existsSync(esbuildBin)) {
    fail('esbuild not found. Run `npm install` first.');
  }

  log(`Node ${process.version} — preflight passed.`);
}

// ---------------------------------------------------------------------------
// Step 1: esbuild bundle
// ---------------------------------------------------------------------------
async function bundleWithEsbuild() {
  log('Patching ink to remove top-level await...');
  const inkReconcilerPath = path.join(projectRoot, 'node_modules', 'ink', 'build', 'reconciler.js');
  if (fs.existsSync(inkReconcilerPath)) {
    let content = fs.readFileSync(inkReconcilerPath, 'utf8');
    content = content.replace(/await import\('\.\/devtools\.js'\);/g, '// removed devtools await');
    content = content.replace(/await loadPackageJson\(\);/g, '{}; // removed loadPackageJson await');
    fs.writeFileSync(inkReconcilerPath, content);
  }

  log('Patching yoga-layout to remove top-level await...');
  const yogaPath = path.join(projectRoot, 'node_modules', 'yoga-layout', 'dist', 'src', 'index.js');
  if (fs.existsSync(yogaPath)) {
    let content = fs.readFileSync(yogaPath, 'utf8');
    content = content.replace(/wrapAssembly\(await loadYoga\(\)\)/g, 'wrapAssembly(loadYoga() /* removed await */)');
    fs.writeFileSync(yogaPath, content);
  }

  log('Bundling with esbuild...');
  fs.mkdirSync(distStandalone, { recursive: true });

  try {
    await esbuild.build({
      entryPoints: [path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js')],
      bundle: true,
      platform: 'node',
      outfile: bundlePath,
      format: 'cjs',
      target: 'node20',
      external: [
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
        // Configs bundlados para funcionar no standalone (já lidam com zavorth.yml ausente graceful)
        // '@zavorth/config/credentials',
        // '@zavorth/config/runtimeEnv',
        // External @zavorth/* services that are not bundled (loaded at runtime)
        '@zavorth/services/*',
        '@zavorth/runtime/*',
        '@zavorth/runtime/actions/*',
        '@zavorth/security/*',
        // Externalize problematic imports that don't exist in source
        './privacy/PrivacyRedactor.js',
        './ToolGroupCatalog.js',
        '../../../domain/commands/UniversalCommandRegistry.js',
        '../../../services/LocalEmbeddingService.js',
        './ToolGroupCatalog.js',
        // Additional problematic imports
        '../../../../domain/commands/index.js',
        '../../../../domain/commands/CommandToToolAdapter.js',
        '../../../domain/commands/UniversalCommandRegistry.js',
        '../../../services/LocalEmbeddingService.js',
        './ToolGroupCatalog.js',
        './privacy/PrivacyRedactor.js',
        // Additional missing providers
        '../../../providers/infrastructure/adapters/AdapterRegistry.js',
        '../../../providers/infrastructure/adapters/GoogleGenAiAdapter.js',
        // Additional missing adapters
        '../../adapters/documents/UniversalDocumentExtractionAdapter.ts',
        '../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts',
        // Externalize problematic imports with no matching exports
        '../../../../adapters/documents/UniversalDocumentExtractionAdapter.ts',
        '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts',
        // Externalize specific problematic files
        'src/adapters/documents/UniversalDocumentExtractionAdapter.ts',
        'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts',
        // Externalize specific problematic files with exact paths
        'src/adapters/documents/UniversalDocumentExtractionAdapter',
        'src/adapters/claude/ClaudeAgentSdkRuntimeAdapter',
        // Add the exact import paths
        '../../../../adapters/documents/UniversalDocumentExtractionAdapter.js',
        '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js',
        '../../../../adapters/documents/UniversalDocumentExtractionAdapter.ts',
        '../../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts',
      ],
      plugins: [
      providerRuntimeConfigTransformPlugin,
      ],
      inject: [path.join(__dirname, 'runtime-stub.mjs')],
      logLevel: 'warning',
    });
  } catch (e) {
    fail(`esbuild failed: ${e.message}`);
  }

  const size = fs.statSync(bundlePath).size;
  log(`Bundle created: ${(size / 1024 / 1024).toFixed(1)} MB`);
}

// ---------------------------------------------------------------------------
// Step 2: Copy native addon sidecar
// ---------------------------------------------------------------------------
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

  let found = null;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      found = candidate;
      break;
    }
  }

  if (!found) {
    fail('better-sqlite3 native addon not found. Run `npm install` first.');
  }

  const targetDir = path.join(distStandalone, 'native');
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(targetDir, 'better_sqlite3.node');
  fs.copyFileSync(found, targetFile);
  log(`Native addon copied: ${path.relative(projectRoot, targetFile)}`);

  // Also copy to bindings' first search path for immediate compatibility
  const bindingsFirstPath = path.join(projectRoot, 'build', 'better_sqlite3.node');
  const buildDir = path.dirname(bindingsFirstPath);
  if (!fs.existsSync(buildDir)) {
    fs.mkdirSync(buildDir, { recursive: true });
  }
  fs.copyFileSync(found, bindingsFirstPath);
  log(`Native addon also copied to bindings' first search path: ${path.relative(projectRoot, bindingsFirstPath)}`);
}

// ---------------------------------------------------------------------------
// Step 3: Create launcher script
// ---------------------------------------------------------------------------
function createLauncher() {
  log('Creating launcher script...');

  if (isWindows) {
    // Windows batch launcher - copies native addon to bindings search path if needed
    const launcherContent = `@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%native"
set "BUILD_DIR=%SCRIPT_DIR%..\\build"

:: Ensure build directory exists for bindings compatibility
if not exist "%BUILD_DIR%" mkdir "%BUILD_DIR%"

:: Copy native addon to build directory for bindings compatibility
if not exist "%BUILD_DIR%\\better_sqlite3.node" (
    copy "%NATIVE_DIR%\\better_sqlite3.node" "%BUILD_DIR%\\better_sqlite3.node" >nul 2>&1
)

set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%NODE_PATH%"
node "%SCRIPT_DIR%zavorth-bundle.cjs" %*
`;
    fs.writeFileSync(launcherPath, launcherContent);
  } else {
    // Unix shell launcher
    const launcherContent = `#!/bin/sh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NATIVE_DIR="$SCRIPT_DIR/native"
BUILD_DIR="$SCRIPT_DIR/../build"

# Ensure build directory exists for bindings compatibility
mkdir -p "$BUILD_DIR"

# Copy native addon to build directory for bindings compatibility
if [ ! -f "$BUILD_DIR/better_sqlite3.node" ]; then
    cp "$NATIVE_DIR/better_sqlite3.node" "$BUILD_DIR/better_sqlite3.node" 2>/dev/null || true
fi

export NODE_PATH="$SCRIPT_DIR:$NATIVE_DIR:$NODE_PATH"
exec node "$SCRIPT_DIR/zavorth-bundle.cjs" "$@"
`;
    fs.writeFileSync(launcherPath, launcherContent);
    fs.chmodSync(launcherPath, 0o755);
  }

  log(`Launcher created: ${path.relative(projectRoot, launcherPath)}`);
}

// ---------------------------------------------------------------------------
// Step 4: Copy Node.js binary
// ---------------------------------------------------------------------------
function copyNodeBinary() {
  log('Copying Node.js binary...');
  fs.copyFileSync(process.execPath, binaryPath);
  fs.chmodSync(binaryPath, 0o755);

  if (os.platform() === 'darwin') {
    spawnSync('codesign', ['--remove-signature', binaryPath], { stdio: 'pipe' });
  }
}

// ---------------------------------------------------------------------------
// Step 5: Summary
// ---------------------------------------------------------------------------
function summary() {
  console.log('');
  console.log(`${BOLD}╭──────────────────────────────────────────╮${RESET}`);
  console.log(`${BOLD}│    Zavorth Standalone Distribution        │${RESET}`);
  console.log(`${BOLD}╰──────────────────────────────────────────╯${RESET}`);
  console.log('');
  console.log(`  Distribution: ${distStandalone}`);
  console.log(`  Platform:     ${os.platform()}-${os.arch()}`);
  console.log(`  Bundle:       ${(fs.statSync(bundlePath).size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`  Native addon: ${(fs.statSync(path.join(distStandalone, 'native', 'better_sqlite3.node')).size / 1024 / 1024).toFixed(1)} MB`);
  console.log('');
  console.log(`  ${BOLD}Contents:${RESET}`);
  console.log(`    ${path.relative(projectRoot, bundlePath)}`);
  console.log(`    ${path.relative(projectRoot, path.join(distStandalone, 'native', 'better_sqlite3.node'))}`);
  console.log(`    ${path.relative(projectRoot, launcherPath)}`);
  console.log(`    ${path.relative(projectRoot, binaryPath)} (Node.js runtime)`);
  console.log('');
  console.log(`  ${BOLD}Usage:${RESET}`);
  console.log(`    ${isWindows ? '.\\dist-standalone\\zavorth.cmd' : './dist-standalone/zavorth'} --help`);
  console.log('');
  console.log(`  ${DIM}Note: This distribution uses a sidecar native addon folder.${RESET}`);
  console.log(`  ${DIM}The launcher automatically copies the native addon to bindings' search path.${RESET}`);
  console.log(`  ${DIM}For a true single binary with native addons, use SEA with a WASM-based SQLite.${RESET}`);
  console.log('');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--check')) {
    preflight();
    success('All prerequisites met. Ready to compile.');
    process.exit(0);
  }

  preflight();
  await bundleWithEsbuild();
  copyNativeAddon();
  createLauncher();
  copyNodeBinary();
  summary();
}

main().catch((e) => {
  fail(`Fatal error: ${e.message}`);
});