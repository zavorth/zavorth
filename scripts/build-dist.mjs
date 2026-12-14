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
import { createRequire } from 'node:module';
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

  // Remove leftovers from interrupted builds so they never leak into the
  // installer payload (NSIS would otherwise ship a second 100 MB bundle).
  for (const entry of fs.readdirSync(distStandalone)) {
    if (/^zavorth-bundle-.*\.cjs\.tmp$/.test(entry) || entry.startsWith('zavorth-bundle.old-')) {
      fs.rmSync(path.join(distStandalone, entry), { force: true });
    }
  }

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

    // @zavorth/* aliases are resolved by the zavorthAliasPlugin below. They
    // must not be external here or the bundle would need dist/src at runtime.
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
          /(require|dynamicRequire)\(['"]\.\.[/\\\\]+shared\/config\/index\.js['"]\)/g,
          (_match, callee) => `${callee}('${sharedConfigIndex.replace(/\\/g, '/')}')`
        );
        const sharedConfigSectionsDir = path.join(projectRoot, 'dist', 'src', 'shared', 'config', 'sections');
        contents = contents.replace(
          /(require|dynamicRequire)\(['"]\.\.[/\\\\]+shared\/config\/sections\/([^'"]+)['"]\)/g,
          (match, callee, section) => {
            const resolved = path.join(sharedConfigSectionsDir, section);
            if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
              return `${callee}('${resolved.replace(/\\/g, '/')}')`;
            }
            return match;
          },
        );
        // These source-relative imports escape dist/src/ when the bundle is
        // evaluated from dist-standalone/. Rewrite them to the real compiled
        // files so esbuild bundles one copy instead of leaving a broken require.
        const sourceRelativeImports = [
          ['../../../domain/commands/UniversalCommandRegistry.js', ['domain', 'commands', 'UniversalCommandRegistry.js']],
          ['../../../services/LocalEmbeddingService.js', ['services', 'LocalEmbeddingService.js']],
          ['../../../providers/infrastructure/adapters/AdapterRegistry.js', ['domain', 'providers', 'infrastructure', 'adapters', 'AdapterRegistry.js']],
          ['../../../providers/infrastructure/adapters/GoogleGenAiAdapter.js', ['domain', 'providers', 'infrastructure', 'adapters', 'GoogleGenAiAdapter.js']],
        ];
        for (const [specifier, segments] of sourceRelativeImports) {
          const resolved = path.join(projectRoot, 'dist', 'src', ...segments);
          const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          contents = contents.replace(
            new RegExp(`(require|dynamicRequire)\\((['"])${escaped}\\2\\)`, 'g'),
            (_match, callee) => `${callee}('${resolved.replace(/\\/g, '/')}')`,
          );
        }
        // Literal lazy loaders become plain requires so esbuild includes the
        // target module instead of emitting a runtime require that only works
        // when dist/src sits next to the bundle.
        contents = contents.replace(
          /lazyRequire\(\s*(['"])([^'"]+)\1\s*,\s*(['"])[^'"]*\3\s*\)/g,
          (_match, quote, specifier) => `require(${quote}${specifier}${quote})`,
        );
        contents = contents.replace(
          /loadServicesModule\(\s*(['"])([^'"]+)\1\s*\)/g,
          (_match, quote, specifier) => `require(${quote}${specifier}${quote})`,
        );
        contents = contents.replace(
          /dynamicRequire\(\s*(['"])([^'"]+)\1\s*\)/g,
          (_match, quote, specifier) => `require(${quote}${specifier}${quote})`,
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

  // Resolve TypeScript path aliases and literal lazy-require helpers so the
  // bundle is genuinely self-contained. Without this, compiled files under
  // dist/src keep `@zavorth/*` and `../..` requires that only resolve when the
  // source tree is present at the exact build-machine location.
  const zavorthAliasRoots = [
    ['@zavorth/config/', path.join('dist', 'src', 'shared', 'config')],
    ['@zavorth/contracts/', path.join('dist', 'src', 'contracts')],
    ['@zavorth/domain/', path.join('dist', 'src', 'domain')],
    ['@zavorth/application/', path.join('dist', 'src', 'application')],
    ['@zavorth/infrastructure/', path.join('dist', 'src', 'infrastructure')],
    ['@zavorth/presentation/', path.join('dist', 'src', 'presentation')],
    ['@zavorth/security/', path.join('dist', 'src', 'security')],
    ['@zavorth/runtime/', path.join('dist', 'src', 'runtime')],
    ['@zavorth/services/', path.join('dist', 'src', 'services')],
    ['@zavorth/shared/', path.join('dist', 'src', 'shared')],
  ];

  const zavorthAliasPlugin = {
    name: 'zavorth-alias',
    setup(build) {
      build.onResolve({ filter: /^@zavorth\// }, (args) => {
        if (args.path === '@zavorth/core' || args.path.startsWith('@zavorth/core/')) {
          const coreDistRoot = path.join(projectRoot, 'packages', 'zavorth-core', 'dist');
          const sub = args.path === '@zavorth/core'
            ? ''
            : args.path.slice('@zavorth/core/'.length).replace(/\.js$/, '');
          const coreCandidates = sub
            ? [path.join(coreDistRoot, sub, 'index.cjs'), path.join(coreDistRoot, `${sub}.cjs`)]
            : [path.join(coreDistRoot, 'index.cjs')];
          for (const coreCandidate of coreCandidates) {
            if (fs.existsSync(coreCandidate)) {
              return { path: coreCandidate };
            }
          }
        }
        const candidates = [];
        for (const [prefix, root] of zavorthAliasRoots) {
          if (args.path.startsWith(prefix)) {
            candidates.push(path.join(projectRoot, root, args.path.slice(prefix.length)));
          }
        }
        // Fallback: @zavorth/<subpath> -> dist/src/<subpath>
        candidates.push(
          path.join(projectRoot, 'dist', 'src', args.path.slice('@zavorth/'.length)),
        );
        // Shared code may live in apps/shared instead of src/shared.
        if (args.path.startsWith('@zavorth/shared/')) {
          candidates.push(
            path.join(
              projectRoot,
              'dist',
              'apps',
              'shared',
              'src',
              args.path.slice('@zavorth/shared/'.length),
            ),
          );
        }
        for (const candidate of candidates) {
          const resolved = tryResolveFile(candidate);
          if (resolved) {
            return { path: resolved };
          }
        }
        return null;
      });
      // Bare "@/" alias (tsconfig.base: "@/*" -> "src/ai-gateway/*"). Compiled
      // output keeps it verbatim, so map it into dist/src/ai-gateway/ here.
      build.onResolve({ filter: /^@\// }, (args) => {
        const candidate = path.join(
          projectRoot,
          'dist',
          'src',
          'ai-gateway',
          args.path.slice('@/'.length),
        );
        const resolved = tryResolveFile(candidate);
        return resolved ? { path: resolved } : null;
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
      plugins: [removeShebangPlugin, zavorthAliasPlugin, relativeResolvePlugin],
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

/**
 * Locates a module staged into the flat standalone NODE_PATH chain. Flat
 * (npm) installs expose every module at the root; pnpm keeps transitive
 * deps beside their consumer, so fall back to resolving from
 * better-sqlite3's (then bindings') real directory, then the .pnpm store.
 */
function resolveStagedModuleSource(mod) {
  const rootSource = path.join(projectRoot, 'node_modules', mod);
  if (fs.existsSync(rootSource)) {
    return rootSource;
  }
  const resolveFrom = (baseDir) => {
    try {
      const pkg = createRequire(path.join(baseDir, 'package.json')).resolve(`${mod}/package.json`);
      return path.dirname(pkg);
    } catch {
      return null;
    }
  };
  const betterSqliteDir = path.join(projectRoot, 'node_modules', 'better-sqlite3');
  const fromBetterSqlite = resolveFrom(betterSqliteDir);
  if (fromBetterSqlite) {
    return fromBetterSqlite;
  }
  const fromBindings = resolveFrom(path.join(betterSqliteDir, 'node_modules', 'bindings'));
  if (fromBindings) {
    return fromBindings;
  }
  const pnpmStore = path.join(projectRoot, 'node_modules', '.pnpm');
  if (fs.existsSync(pnpmStore)) {
    for (const entry of fs.readdirSync(pnpmStore, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith(`${mod}@`)) continue;
      const candidate = path.join(pnpmStore, entry.name, 'node_modules', mod);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return rootSource;
}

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

  // Collect transitive runtime dependencies so externalized packages resolve
  // cleanly inside dist-standalone/node_modules without missing leaf modules.
  const collectTransitiveDeps = (seedModules) => {
    const visited = new Set();
    const queue = [...seedModules];
    while (queue.length > 0) {
      const mod = queue.shift();
      if (!mod || visited.has(mod)) continue;
      const source = resolveStagedModuleSource(mod);
      if (!fs.existsSync(source)) continue;
      visited.add(mod);
      const pkgJsonPath = path.join(source, 'package.json');
      if (fs.existsSync(pkgJsonPath)) {
        try {
          const modPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
          for (const depName of Object.keys(modPkg.dependencies || {})) {
            if (!visited.has(depName)) {
              queue.push(depName);
            }
          }
        } catch {
          // Ignore malformed third-party package.json during transitive walk.
        }
      }
    }
    return [...visited];
  };

  const requiredModules = ['better-sqlite3', 'bindings', 'file-uri-to-path'];
  const optionalModules = ['better-sqlite3-multiple-ciphers'];
  const allToStage = collectTransitiveDeps([...requiredModules, ...optionalModules]);

  for (const mod of requiredModules) {
    if (!allToStage.includes(mod)) {
      fail(`Required module '${mod}' not found in node_modules. Run \`npm install\` first.`);
    }
  }

  for (const mod of allToStage) {
    const source = resolveStagedModuleSource(mod);
    const target = path.join(distStandalone, 'node_modules', mod);
    if (fs.existsSync(source)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(source, target, { recursive: true, dereference: true });
      success(`JS module staged: node_modules/${mod}/`);
    }
  }
}

// ---------------------------------------------------------------------------
// Step 3: Emit launchers
// ---------------------------------------------------------------------------

function emitLaunchers() {
  log('Generating standalone launchers...');

  // Windows batch launcher
  const windowsLauncher = `@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%native"
set "MODULES_DIR=%SCRIPT_DIR%node_modules"

if not defined ZAVORTH_HOME (
    set "ZAVORTH_HOME=%USERPROFILE%\\.zavorth"
)
set "ZAVORTH_STANDALONE=1"

set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%MODULES_DIR%;%NODE_PATH%"

if exist "%SCRIPT_DIR%zavorth.exe" (
    "%SCRIPT_DIR%zavorth.exe" "%SCRIPT_DIR%zavorth-bundle.cjs" %*
) else (
    node "%SCRIPT_DIR%zavorth-bundle.cjs" %*
)
`;
  fs.writeFileSync(windowsLauncherPath, windowsLauncher, 'utf8');

  // POSIX shell launcher
  const posixLauncher = `#!/bin/sh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NATIVE_DIR="$SCRIPT_DIR/native"
MODULES_DIR="$SCRIPT_DIR/node_modules"

if [ -z "$ZAVORTH_HOME" ]; then
    export ZAVORTH_HOME="$HOME/.zavorth"
fi
export ZAVORTH_STANDALONE=1

export NODE_PATH="$SCRIPT_DIR:$NATIVE_DIR:$MODULES_DIR:$NODE_PATH"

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

  const smokeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-smoke-'));
  const isolatedEnv = {
    ...process.env,
    ZAVORTH_HOME: smokeHome,
    NODE_PATH: `${distStandalone}${path.delimiter}${path.join(distStandalone, 'native')}${path.delimiter}${path.join(distStandalone, 'node_modules')}`,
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

  fs.rmSync(smokeHome, { recursive: true, force: true });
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
