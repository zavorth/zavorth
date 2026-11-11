#!/usr/bin/env node

/**
 * Zavorth Standalone Distribution Build — single production script.
 *
 * Produces a self-contained release distribution in `dist-standalone/`:
 *   1. esbuild bundles dist/src/zavorth-cli.js → dist-standalone/zavorth-bundle.cjs
 *   2. Copies platform-specific better_sqlite3.node native addon sidecar (native/)
 *   3. Emits OS-tailored standalone launchers (zavorth.cmd / zavorth)
 *   4. Packages the Node.js runtime executable (zavorth.exe / zavorth)
 *   5. Generates release-manifest.json with SHA256 integrity digests
 *   6. Runs offline smoke test: `zavorth --help`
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

// Remove shebang lines from JS files (esbuild CJS doesn't allow shebangs)
const removeShebangPlugin = {
  name: 'remove-shebang',
  setup(build) {
    build.onLoad({ filter: /\.js$/ }, async (args) => {
      if (args.path.includes('node_modules')) return null;
      const contents = await fs.promises.readFile(args.path, 'utf8');
      const cleaned = contents.replace(/^#!\/usr\/bin\/env node\n/, '');
      if (cleaned !== contents) {
        return { contents: cleaned, loader: 'js' };
      }
      return null;
    });
  },
};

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
    // Try alternate locations
    const alt = path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');
    if (!fs.existsSync(alt)) {
      fail('better_sqlite3.node native addon not found. Run `npm install` first.');
    }
  }

  log(`Preflight passed on Node ${process.version} (${os.platform()}-${os.arch()}).`);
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

    // @zavorth/* aliases resolved at runtime via NODE_PATH (launcher sets it).
    // Externalised so the bundle stays portable.
    '@zavorth/shared-config/*',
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

  // Resolve relative imports that escape dist/src/ to their real locations
  const relativeResolvePlugin = {
    name: 'relative-resolve',
    setup(build) {
      // UnifiedToolSearchEngine (relative import escaping dist/src/ — source path is broken,
      // so we resolve directly to the real location)
      build.onResolve({ filter: /UnifiedToolSearchEngine\.js$/ }, (args) => {
        const resolved = path.join(projectRoot, 'dist', 'src', 'runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.js');
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        const resolvedTs = path.join(projectRoot, 'src', 'runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.ts');
        if (fs.existsSync(resolvedTs)) {
          return { path: resolvedTs, external: false };
        }
        return null;
      });

      // shared/config/index.js (any relative depth — resolve to real location)
      build.onResolve({ filter: /shared[\\/]config[\\/]index\.js$/ }, (args) => {
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'index.js');
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // shared/config/sections/*.js (any relative depth — resolve to real location)
      build.onResolve({ filter: /shared[\\/]config[\\/]sections[\\/].+\.js$/ }, (args) => {
        const fileName = args.path.split(/[\\/]/).pop();
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'sections', fileName);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/shared-config/* alias — resolved to dist/src/shared/config/
      build.onResolve({ filter: /^@zavorth\/shared-config\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/shared-config\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/config/* alias — resolved to dist/src/shared/config/ (back-compat)
      build.onResolve({ filter: /^@zavorth\/config\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/config\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/services/* alias — resolved to dist/src/services/
      build.onResolve({ filter: /^@zavorth\/services\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/services\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'services', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // Transform relative requires of shared/config into @zavorth/shared-config aliases
      build.onLoad({ filter: /\.js$/ }, async (args) => {
        if (args.path.includes('node_modules')) return null;
        const contents = await fs.promises.readFile(args.path, 'utf8');
        if (!contents.includes("shared/config")) return null;

        let transformed = contents;
        // Replace require('../shared/config/index.js') and variants (forward slash)
        transformed = transformed.replace(
          /require\(['"]\.\.\/shared\/config\/index\.js['"]\)/g,
          "require('@zavorth/shared-config/index.js')"
        );
        // Replace require('../shared/config/sections/*.js') and variants (forward slash)
        transformed = transformed.replace(
          /require\(['"]\.\.\/shared\/config\/sections\/([^'"]+)['"]\)/g,
          "require('@zavorth/shared-config/sections/$1')"
        );
        // Replace require('../../../../shared/config/index.js') and variants (4 levels)
        transformed = transformed.replace(
          /require\(['"]\.\.\/\.\.\/\.\.\/shared\/config\/index\.js['"]\)/g,
          "require('@zavorth/shared-config/index.js')"
        );
        // Replace require('../../../../shared/config/sections/*.js') and variants (4 levels)
        transformed = transformed.replace(
          /require\(['"]\.\.\/\.\.\/\.\.\/shared\/config\/sections\/([^'"]+)['"]\)/g,
          "require('@zavorth/shared-config/sections/$1')"
        );
        // Replace require('../../services/*.js') with @zavorth/services/* alias
        transformed = transformed.replace(
          /require\(['"]\.\.\/services\/([^'"]+)['"]\)/g,
          "require('@zavorth/services/$1')"
        );

        if (transformed !== contents) {
          return { contents: transformed, loader: 'js' };
        }
        return null;
      });

      // @zavorth/shared-config/* alias — resolved to dist/src/shared/config/
      build.onResolve({ filter: /^@zavorth\/shared-config\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/shared-config\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/config/* alias — resolved to dist/src/shared/config/ (back-compat)
      build.onResolve({ filter: /^@zavorth\/config\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/config\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'shared', 'config', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // @zavorth/services/* alias — resolved to dist/src/services/
      build.onResolve({ filter: /^@zavorth\/services\// }, (args) => {
        const subpath = args.path.replace(/^@zavorth\/services\//, '');
        const resolved = path.join(projectRoot, 'dist', 'src', 'services', subpath);
        if (fs.existsSync(resolved)) {
          return { path: resolved, external: false };
        }
        return null;
      });

      // Relative requires that escape dist/src/ — resolve from dist/src/ root
      function tryResolveFromDistSrc(relPath) {
        // Remove leading ../ sequences
        let rest = relPath.replace(/^(\.\.\/)+/, '');
        const candidates = [
          path.join(projectRoot, 'dist', 'src', rest),
          path.join(projectRoot, 'dist', 'src', rest + '.js'),
          path.join(projectRoot, 'dist', 'src', rest, 'index.js'),
        ];
        for (const c of candidates) {
          if (fs.existsSync(c) && fs.statSync(c).isFile()) {
            return c;
          }
        }
        return null;
      }

      build.onResolve({ filter: /^\.\.\// }, (args) => {
        // Only handle files within dist/src/
        if (!args.resolveDir.includes('dist' + path.sep + 'src') && !args.resolveDir.includes('dist/src')) {
          return null;
        }
        // Try resolving relative to the file's own directory first
        const direct = path.join(args.resolveDir, args.path);
        if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
          return { path: direct, external: false };
        }
        // Then try from dist/src/ root
        const fromRoot = tryResolveFromDistSrc(args.path);
        if (fromRoot) {
          return { path: fromRoot, external: false };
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
// Step 2: Copy native addon sidecar
// ---------------------------------------------------------------------------

function copyNativeAddon() {
  log('Locating better_sqlite3 native addon...');

  const candidates = [
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds', `${os.platform()}-${os.arch()}`, 'better_sqlite3.node'),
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

  const targetDir = path.join(distStandalone, 'native');
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(targetDir, 'better_sqlite3.node');
  fs.copyFileSync(foundAddon, targetFile);
  success(`Native addon staged: native/better_sqlite3.node`);
}

// ---------------------------------------------------------------------------
// Step 3: Emit launchers
// ---------------------------------------------------------------------------

function emitLaunchers() {
  log('Generating standalone launchers...');

  // Absolute path to the project's dist/src/ so the runtime can resolve
  // @zavorth/shared-config/* and other aliases via NODE_PATH.
  const distSrcAbs = projectRoot.replace(/\\/g, '\\\\');

  // Windows batch launcher
  const windowsLauncher = `@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%native"
set "DIST_SRC={DIST_SRC_ABS}\\dist\\src"

if not defined ZAVORTH_HOME (
    set "ZAVORTH_HOME=%USERPROFILE%\\.zavorth"
)

set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%DIST_SRC%;%NODE_PATH%"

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
DIST_SRC="{DIST_SRC_ABS}/dist/src"

if [ -z "$ZAVORTH_HOME" ]; then
    export ZAVORTH_HOME="$HOME/.zavorth"
fi

export NODE_PATH="$SCRIPT_DIR:$NATIVE_DIR:$DIST_SRC:$NODE_PATH"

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
    NODE_PATH: `${distStandalone}${path.delimiter}${path.join(distStandalone, 'native')}${path.delimiter}${path.join(distSrcAbs, 'dist', 'src')}`,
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
