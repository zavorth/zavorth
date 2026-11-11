#!/usr/bin/env node

/**
 * Zavorth Standalone Distribution Build — single production script.
 *
 * Produces a self-contained release distribution in `dist-standalone/`:
 *   1. esbuild bundles dist/src/zavorth-cli.js → dist-standalone/zavorth-bundle.cjs
 *   2. Copies platform-specific better_sqlite3.node native addon sidecar (native/)
 *   3. Copies better-sqlite3 JS dependency chain (bindings, file-uri-to-path)
 *   4. Emits OS-tailored standalone launchers (zavorth.cmd / zavorth)
 *   5. Packages the Node.js runtime executable (zavorth.exe / zavorth)
 *   6. Generates release-manifest.json with SHA256 integrity digests
 *   7. Runs offline smoke test: `zavorth --help` (optional, --no-verify skips)
 *
 * No runtime stubs are injected. Externalised modules fail loudly if missing
 * at runtime — no silent fakes.
 *
 * Usage: node scripts/build-dist.mjs [--no-verify]
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distStandalone = path.join(projectRoot, 'dist-standalone');
const bundlePath = path.join(distStandalone, 'zavorth-bundle.cjs');
const manifestPath = path.join(distStandalone, 'release-manifest.json');

const isWindows = os.platform() === 'win32';
const isMac = os.platform() === 'darwin';
const noVerify = process.argv.includes('--no-verify');

const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const binaryPath = path.join(distStandalone, binaryName);
const windowsLauncherPath = path.join(distStandalone, 'zavorth.cmd');
const posixLauncherPath = path.join(distStandalone, 'zavorth');

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

function log(msg) {
  process.stdout.write(`[build-dist] ${msg}\n`);
}

function success(msg) {
  process.stdout.write(`[build-dist] ✅ ${msg}\n`);
}

function fail(msg) {
  process.stderr.write(`[build-dist] ❌ ERROR: ${msg}\n`);
  process.exit(1);
}

async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function getPackageVersion() {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    return parsed.version || '2.0.0';
  } catch {
    return '2.0.0';
  }
}

// ---------------------------------------------------------------------------
// Step 0: Preflight
// ---------------------------------------------------------------------------

function preflight() {
  const nodeVersion = process.versions.node.split('.').map(Number);
  if (nodeVersion[0] < 20) {
    fail(`Node >= 20 required. Detected: ${process.version}`);
  }

  const cliEntry = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  if (!fs.existsSync(cliEntry)) {
    fail('dist/src/zavorth-cli.js not found. Run `npm run build` first (TypeScript compilation).');
  }

  const nativeAddon = path.join(
    projectRoot,
    'node_modules',
    'better-sqlite3',
    'prebuilds',
    `${os.platform()}-${os.arch()}`,
    'better_sqlite3.node',
  );
  if (!fs.existsSync(nativeAddon)) {
    const alt = path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');
    if (!fs.existsSync(alt)) {
      fail('better_sqlite3.node native addon not found. Run `npm install` first.');
    }
  }

  log(`Preflight passed on Node ${process.version} (${os.platform()}-${os.arch()}).`);
}

// ---------------------------------------------------------------------------
// Helper: try to resolve a file path with common extensions
// ---------------------------------------------------------------------------

function tryResolveFile(filePath) {
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return filePath;
  }
  const withJs = filePath + '.js';
  if (fs.existsSync(withJs) && fs.statSync(withJs).isFile()) {
    return withJs;
  }
  const indexJs = path.join(filePath, 'index.js');
  if (fs.existsSync(indexJs) && fs.statSync(indexJs).isFile()) {
    return indexJs;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Step 1: esbuild bundle
// ---------------------------------------------------------------------------

async function bundleApplication() {
  log('Bundling application with esbuild...');
  fs.mkdirSync(distStandalone, { recursive: true });

  // Modules externalised at bundle time. They resolve at runtime via NODE_PATH
  // (set by the launcher) or as native sidecar. No stubs are injected — a
  // missing module fails loudly at runtime, not silently.
  const externalList = [
    // Native addon — sidecar only (platform-specific .node file)
    'better-sqlite3',
    'better-sqlite3-multiple-ciphers',

    // Node built-ins that esbuild should not bundle
    'readline/promises',

    // Heavy optional UI deps not needed for the CLI happy path
    'ink',
    'yoga-layout',
    'playwright-core',
    'chromium-bidi/*',
    '@sendgrid/mail',
    '@aws-sdk/client-ses',
    '@aws-sdk/*',
    'auth0',
    'node-gyp',
    'fsevents',

    // @zavorth/* aliases resolved at build time by esbuild (bundled into the CJS).
    // Only @zavorth/* modules that AREN'T part of our own src/ stay external.
    '@zavorth/services/*',
    '@zavorth/runtime/*',
    '@zavorth/runtime/actions/*',
    '@zavorth/security/*',

    // Problematic source-relative imports kept external for transparency.
    '../../../domain/commands/UniversalCommandRegistry.js',
    '../../../services/LocalEmbeddingService.js',
    '../../../providers/infrastructure/adapters/AdapterRegistry.js',
    '../../../providers/infrastructure/adapters/GoogleGenAiAdapter.js',
  ];

  const tempBundlePath = path.join(distStandalone, `zavorth-bundle-${Date.now()}.cjs.tmp`);

  // Remove shebang lines from JS files (esbuild CJS doesn't allow shebangs)
  const removeShebangPlugin = {
    name: 'remove-shebang',
    setup(build) {
      build.onLoad({ filter: /\.js$/ }, async (args) => {
        if (args.path.includes('node_modules')) return null;
        let contents = await fs.promises.readFile(args.path, 'utf8');
        const cleaned = contents.replace(/^#!\/usr\/bin\/env node\n/, '');
        if (cleaned !== contents) {
          contents = cleaned;
        }

        // Convert shared/config/* requires to absolute dist/src/ paths
        // so esbuild bundles them statically (no dynamicRequire, no alias needed).
        // [/\\\\]+ matches one or more / or \ directory separators.
        const sharedConfigIndex = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'index.js');
        contents = contents.replace(
          /(?:require|dynamicRequire)\(['"]\.\.[/\\\\]+shared\/config\/index\.js['"]\)/g,
          () => `'${sharedConfigIndex.replace(/\\/g, '/')}'`
        );
        const sharedConfigSectionsDir = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'sections');
        contents = contents.replace(
          /(?:require|dynamicRequire)\(['"]\.\.[/\\\\]+shared\/config\/sections\/([^'"]+)['"]\)/g,
          (match, section) => {
            const resolved = path.join(sharedConfigSectionsDir, section);
            if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
              return `'${resolved.replace(/\\/g, '/')}'`;
            }
            return match;
          },
        );
        // Convert other directory/dynamic requires to explicit ./index.js requires
        contents = contents.replace(
          /(?:require|dynamicRequire)\(['"]\.\.[/\\\\]+[^'"]+['"]\)/g,
          (match) => {
            // Extract the relative path from require('...') or dynamicRequire('...')
            const inner = match.replace(/^(?:require|dynamicRequire)\(['"]/, '').replace(/['"]\)$/, '');
            const clean = inner.replace(/[\/\\]+$/, '');
            const absPath = path.join(path.dirname(args.path), clean);
            const indexJs = path.join(absPath, 'index.js');
            if (fs.existsSync(indexJs) && fs.statSync(indexJs).isFile()) {
              const rel = path.relative(path.dirname(args.path), indexJs).replace(/\\/g, '/');
              return `require('./${rel}')`;
            }
            return match;
          },
        );

        return { contents, loader: 'js' };
      });
    },
  };

  // Resolve relative imports that escape dist/src/ to their real locations.
  // This catches requires esbuild can't resolve statically (e.g. dynamicRequire,
  // deep ../ chains) by mapping them to absolute paths under dist/src/.
  const relativeResolvePlugin = {
    name: 'relative-resolve',
    setup(build) {
      // UnifiedToolSearchEngine (relative import path is broken in dist/)
      build.onResolve({ filter: /UnifiedToolSearchEngine\.js$/ }, (args) => {
        const resolved = path.join(
          projectRoot,
          'dist',
          'src',
          'runtime',
          'agent',
          'tools',
          'UnifiedToolSearchEngine.js',
        );
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // shared/config/index.js — any relative depth or alias
      build.onResolve({ filter: /shared[\\/]config[\\/]index\.js$/ }, (args) => {
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'index.js');
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // shared/config/sections/*.js — any relative depth
      build.onResolve({ filter: /shared[\\/]config[\\/]sections[\\/].+\.js$/ }, (args) => {
        const fileName = args.path.split(/[\\/]/).pop();
        const resolved = path.join(
          projectRoot,
          'dist',
          'src',
          'shared',
          'config',
          'sections',
          fileName,
        );
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/services/* alias
      build.onResolve({ filter: /^@zavorth\/services\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/services\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'services', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

    },
  };

  try {
    await esbuild.build({
      entryPoints: [path.join(projectRoot, 'scripts', '_standalone-entry.js')],
      bundle: true,
      platform: 'node',
      outfile: tempBundlePath,
      format: 'cjs',
      target: 'node20',
      external: externalList,
      plugins: [removeShebangPlugin, relativeResolvePlugin],
      logLevel: 'warning',
    });
  } catch (err) {
    fail(`Bundle creation failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (fs.existsSync(bundlePath)) {
    try {
      fs.unlinkSync(bundlePath);
    } catch {
      const oldBackup = path.join(distStandalone, `zavorth-bundle.old-${Date.now()}`);
      fs.renameSync(bundlePath, oldBackup);
    }
  }

  fs.renameSync(tempBundlePath, bundlePath);

  const bundleSize = fs.statSync(bundlePath).size;
  success(`Bundle generated: ${(bundleSize / (1024 * 1024)).toFixed(2)} MB`);
}

// ---------------------------------------------------------------------------
// Step 2: Copy native addon sidecar + JS dependency chain
// ---------------------------------------------------------------------------

function copyNativeAddon() {
  log('Locating better_sqlite3 native addon and JS module chain...');

  const candidates = [
    path.join(
      projectRoot,
      'node_modules',
      'better-sqlite3',
      'prebuilds',
      `${os.platform()}-${os.arch()}`,
      'better_sqlite3.node',
    ),
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node'),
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
    fail('Could not locate better_sqlite3.node native addon. Run `npm install` first.');
  }

  // Stage native addon sidecar
  const nativeDir = path.join(distStandalone, 'native');
  fs.mkdirSync(nativeDir, { recursive: true });
  fs.copyFileSync(foundAddon, path.join(nativeDir, 'better_sqlite3.node'));
  success(`Native addon staged: native/better_sqlite3.node`);

  // Stage the better-sqlite3 JS module dependency chain so require('better-sqlite3')
  // resolves at runtime via NODE_PATH. Chain: better-sqlite3 -> bindings ->
  // file-uri-to-path. Copy all three.
  const modulesToStage = ['better-sqlite3', 'bindings', 'file-uri-to-path'];
  for (const mod of modulesToStage) {
    const source = path.join(projectRoot, 'node_modules', mod);
    const target = path.join(distStandalone, 'node_modules', mod);
    if (fs.existsSync(source)) {
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(source, target, { recursive: true, dereference: true });
      success(`JS module staged: node_modules/${mod}/`);
    } else {
      fail(`Required module '${mod}' not found in node_modules. Run \`npm install\` first.`);
    }
  }
}

// ---------------------------------------------------------------------------
// Step 3: Emit launchers
// ---------------------------------------------------------------------------

function emitLaunchers() {
  log('Generating standalone launchers...');

  const distSrcAbs = projectRoot.replace(/\\/g, '\\\\');

  // Windows batch launcher
  const windowsLauncher = `@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%native"
set "MODULES_DIR=%SCRIPT_DIR%node_modules"
set "DIST_SRC={DIST_SRC_ABS}\\dist\\src"

if not defined ZAVORTH_HOME (
    set "ZAVORTH_HOME=%USERPROFILE%\\.zavorth"
)

set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%MODULES_DIR%;%DIST_SRC%;%NODE_PATH%"

if exist "%SCRIPT_DIR%zavorth.exe" (
    "%SCRIPT_DIR%zavorth.exe" "%SCRIPT_DIR%zavorth-bundle.cjs" %*
) else (
    node "%SCRIPT_DIR%zavorth-bundle.cjs" %*
)
`.replace('{DIST_SRC_ABS}', distSrcAbs);
  fs.writeFileSync(windowsLauncherPath, windowsLauncher, 'utf8');

  // POSIX shell launcher
  const posixLauncher = `#!/bin/sh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NATIVE_DIR="$SCRIPT_DIR/native"
MODULES_DIR="$SCRIPT_DIR/node_modules"
DIST_SRC="{DIST_SRC_ABS}/dist/src"

if [ -z "$ZAVORTH_HOME" ]; then
    export ZAVORTH_HOME="$HOME/.zavorth"
fi

export NODE_PATH="$SCRIPT_DIR:$NATIVE_DIR:$MODULES_DIR:$DIST_SRC:$NODE_PATH"

if [ -x "$SCRIPT_DIR/zavorth" ] && [ -f "$SCRIPT_DIR/zavorth" ]; then
    exec "$SCRIPT_DIR/zavorth" "$SCRIPT_DIR/zavorth-bundle.cjs" "$@"
else
    exec node "$SCRIPT_DIR/zavorth-bundle.cjs" "$@"
fi
`.replace('{DIST_SRC_ABS}', projectRoot);
  fs.writeFileSync(posixLauncherPath, posixLauncher, 'utf8');
  try {
    fs.chmodSync(posixLauncherPath, 0o755);
  } catch {
    // Ignore on Windows filesystems
  }

  success('Launchers written (zavorth.cmd, zavorth).');
}

// ---------------------------------------------------------------------------
// Step 4: Copy Node.js runtime binary
// ---------------------------------------------------------------------------

function copyRuntimeBinary() {
  log('Copying Node.js runtime executable...');
  const tempBinaryPath = path.join(distStandalone, `${binaryName}.tmp`);
  fs.copyFileSync(process.execPath, tempBinaryPath);
  try {
    fs.chmodSync(tempBinaryPath, 0o755);
  } catch {
    // Ignore on Windows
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
  success(`Runtime binary: ${binaryName}`);
}

// ---------------------------------------------------------------------------
// Step 5: Release manifest
// ---------------------------------------------------------------------------

async function generateReleaseManifest() {
  log('Generating release manifest (SHA256 digests)...');
  const files = [];

  async function walk(dir) {
    for (const entry of fs.readdirSync(dir)) {
      if (entry === 'release-manifest.json' || entry.includes('.old-') || entry.includes('.tmp')) {
        continue;
      }
      const full = path.join(dir, entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        await walk(full);
      } else if (stat.isFile()) {
        const rel = path.relative(distStandalone, full).replace(/\\/g, '/');
        const sha256 = await computeFileSha256(full);
        files.push({
          name: rel,
          size: stat.size,
          sha256,
        });
      }
    }
  }

  await walk(distStandalone);
  files.sort((a, b) => a.name.localeCompare(b.name));

  const manifest = {
    version: getPackageVersion(),
    buildTimestamp: new Date().toISOString(),
    platform: os.platform(),
    arch: os.arch(),
    files,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  success(`Release manifest: ${files.length} artifacts cataloged.`);
}

// ---------------------------------------------------------------------------
// Step 6: Offline smoke test
// ---------------------------------------------------------------------------

function verifyStandaloneDistribution() {
  if (noVerify) {
    log('Skipping verification (--no-verify).');
    return;
  }

  log('Running offline smoke test: zavorth --help...');

  if (!fs.existsSync(bundlePath)) {
    fail('Verification failed: zavorth-bundle.cjs is missing.');
  }

  const nativeAddonPath = path.join(distStandalone, 'native', 'better_sqlite3.node');
  if (!fs.existsSync(nativeAddonPath)) {
    fail('Verification failed: native/better_sqlite3.node is missing.');
  }

  const distSrcAbs = projectRoot;
  const isolatedEnv = {
    ...process.env,
    NODE_PATH: `${distStandalone}${path.delimiter}${path.join(distStandalone, 'native')}${path.delimiter}${path.join(distStandalone, 'node_modules')}${path.delimiter}${path.join(distSrcAbs, 'dist', 'src')}`,
  };

  const testRun = spawnSync(process.execPath, [bundlePath, '--help'], {
    env: isolatedEnv,
    encoding: 'utf8',
    timeout: 120000,
  });

  if (testRun.status !== 0) {
    const errorDetails = testRun.error ? testRun.error.message : (testRun.stderr || testRun.stdout);
    fail(`Standalone smoke test failed (code ${testRun.status}): ${errorDetails}`);
  }

  success('Standalone smoke test passed (`zavorth --help` works).');
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function printSummary() {
  const bundleSize = (fs.statSync(bundlePath).size / (1024 * 1024)).toFixed(2);
  const addonPath = path.join(distStandalone, 'native', 'better_sqlite3.node');
  const addonSize = fs.existsSync(addonPath)
    ? (fs.statSync(addonPath).size / (1024 * 1024)).toFixed(2)
    : 'N/A';

  process.stdout.write('\n');
  process.stdout.write('============================================\n');
  process.stdout.write('   Zavorth Standalone Build Complete        \n');
  process.stdout.write('============================================\n');
  process.stdout.write(`  Target:       ${distStandalone}\n`);
  process.stdout.write(`  Platform:     ${os.platform()}-${os.arch()}\n`);
  process.stdout.write(`  Bundle:       ${bundleSize} MB\n`);
  process.stdout.write(`  Native addon: ${addonSize} MB\n`);
  process.stdout.write(`  Manifest:     release-manifest.json (SHA256)\n`);
  process.stdout.write(`  Stubs:        none (externalised modules fail loudly)\n`);
  process.stdout.write(`  Verify:       ${isWindows ? '.\\dist-standalone\\zavorth.cmd' : './dist-standalone/zavorth'} --help\n`);
  process.stdout.write('============================================\n\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  preflight();
  await bundleApplication();
  copyNativeAddon();
  emitLaunchers();
  copyRuntimeBinary();
  await generateReleaseManifest();
  verifyStandaloneDistribution();
  printSummary();
}

main().catch((err) => {
  fail(`Unhandled build failure: ${err instanceof Error ? err.stack : String(err)}`);
});
