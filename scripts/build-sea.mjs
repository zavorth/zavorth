import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distStandalone = path.join(projectRoot, 'dist-standalone');
const bundlePath = path.join(distStandalone, 'zavorth-bundle.cjs');
const seaConfigPath = path.join(distStandalone, 'sea-config.json');
const seaBlobPath = path.join(distStandalone, 'sea-prep.blob');
const isWindows = os.platform() === 'win32';
const isMac = os.platform() === 'darwin';
const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const binaryPath = path.join(distStandalone, binaryName);
const sentinel = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

function log(msg) { console.log(`${CYAN}[compile]${RESET} ${msg}`); }
function success(msg) { console.log(`${GREEN}✅ ${msg}${RESET}`); }
function fail(msg) { console.error(`${RED}❌ ${msg}${RESET}`); process.exit(1); }

// Plugin to provide a virtual better-sqlite3 module that uses the SEA asset
const betterSqlite3Plugin = {
  name: 'better-sqlite3-virtual',
  setup(build) {
    // Provide a virtual better-sqlite3 module that uses the SEA asset
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: 'better-sqlite3',
      namespace: 'better-sqlite3-virtual',
    }));

    build.onLoad({ filter: /.*/, namespace: 'better-sqlite3-virtual' }, async () => {
      const contents = `
// Virtual better-sqlite3 module for SEA
const fs = require('fs');
const path = require('path');
const os = require('os');

// Find the native addon in SEA assets
function findNativeAddon() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'better_sqlite3.node'),
    path.join(__dirname, 'better_sqlite3.node'),
    path.join(process.cwd(), 'better_sqlite3.node'),
    path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Create a minimal better-sqlite3 compatible API
const nativePath = (function() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'better_sqlite3.node'),
    path.join(__dirname, 'better_sqlite3.node'),
    path.join(process.cwd(), 'better_sqlite3.node'),
    path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'),
  ];
  for (const p of candidates) {
    if (require('fs').existsSync(p)) return p;
  }
  return null;
})();

if (!nativePath) {
  throw new Error('Could not find better-sqlite3 native addon. Please ensure the native/ folder is distributed alongside the binary.');
}

// Copy to temp dir for require()
const tmpDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'zavorth-sqlite3-'));
const destPath = require('path').join(tmpDir, 'better_sqlite3.node');
require('fs').copyFileSync(nativePath, destPath);

// Load the native addon directly
const native = require(destPath);

// Export a minimal better-sqlite3 compatible API
class Database {
  constructor(filename, options) {
    this.db = new native.Database(filename, options);
  }
  
  prepare(sql) {
    return this.db.prepare(sql);
  }
  
  exec(sql) {
    return this.db.exec(sql);
  }
  
  close() {
    return this.db.close();
  }
  
  checkpoint() {
    return this.db.checkpoint();
  }
  
  backup(filename) {
    return this.db.backup(filename);
  }
  
  serialize() {
    return this.db.serialize();
  }
  
  interrupt() {
    return this.db.interrupt();
  }
  
  function(name, options) {
    return this.db.function(name, options);
  }
  
  aggregate(name, options) {
    return this.db.aggregate(name, options);
  }
  
  table(name) {
    return this.db.table(name);
  }
  
  pragma(pragma) {
    return this.db.pragma(pragma);
  }
  
  get journal_mode() {
    return this.db.journal_mode;
  }
  
  set journal_mode(value) {
    this.db.journal_mode = value;
  }
  
  get defaultSafeIntegers() {
    return this.db.defaultSafeIntegers;
  }
  
  set defaultSafeIntegers(value) {
    this.db.defaultSafeIntegers = value;
  }
}

module.exports = Database;
module.exports.default = Database;
`;
      return { contents, loader: 'js' };
    });
  },
};

// Main build function
async function main() {
  // Preflight checks
  const nodeVersion = process.versions.node.split('.').map(Number);
  if (nodeVersion[0] < 20) {
    fail(`Node >= 20 required for SEA. Found: ${process.version}`);
  }

  const cliEntry = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  if (!fs.existsSync(cliEntry)) {
    fail('dist/src/zavorth-cli.js not found. Run `npm run build` first.');
  }

  log(`Node ${process.version} — preflight passed.`);

  // Clean and create dist-standalone
  if (fs.existsSync(distStandalone)) {
    fs.rmSync(distStandalone, { recursive: true, force: true });
  }
  fs.mkdirSync(distStandalone, { recursive: true });

  // Build with esbuild using plugin
  log('Bundling with esbuild (with better-sqlite3 runtime plugin)...');

  try {
    await esbuild.build({
      entryPoints: [path.join(projectRoot, 'scripts', 'sea-entry.js')],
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
        '../execution/ExternalExecutor.js',
        '@sendgrid/mail',
        '@aws-sdk/client-ses',
        '@aws-sdk/*',
        'auth0',
        '../../../../adapters/codex/index.js',
        '@zavorth/config/credentials',
        '@zavorth/config/runtimeEnv',
      ],
      logLevel: 'warning',
      plugins: [betterSqlite3Plugin],
    });
  } catch (e) {
    fail(`esbuild failed: ${e.message}`);
  }

  const size = fs.statSync(bundlePath).size;
  log(`Bundle created: ${(size / 1024 / 1024).toFixed(1)} MB`);

  // Copy native addon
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
          if (file.endsWith('.node')) candidates.push(path.join(fullDir, file));
        }
      }
    }
  }

  let found = null;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) { found = candidate; break; }
  }

  if (!found) {
    log('⚠️  better-sqlite3 native addon not found — binary will require it at runtime.');
  } else {
    const targetDir = path.join(distStandalone, 'native');
    fs.mkdirSync(targetDir, { recursive: true });
    const targetFile = path.join(targetDir, 'better_sqlite3.node');
    fs.copyFileSync(found, targetFile);
    log(`Native addon copied: ${path.relative(projectRoot, targetFile)}`);
  }

  // Generate SEA blob
  log('Generating Node SEA configuration...');
  const nativeAddonPath = path.join(distStandalone, 'native', 'better_sqlite3.node');
  const assets = {};
  if (fs.existsSync(nativeAddonPath)) {
    assets['better_sqlite3.node'] = nativeAddonPath;
  }

  const seaConfig = {
    main: bundlePath,
    output: seaBlobPath,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: true,
    assets,
  };

  fs.writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2));

  log('Generating SEA preparation blob...');
  const result = spawnSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
    cwd: distStandalone,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 60000,
  });

  if (result.status !== 0) {
    fail(`SEA blob generation failed:\n${result.stderr || result.stdout}`);
  }

  if (!fs.existsSync(seaBlobPath)) fail('SEA blob was not generated.');

  const size2 = fs.statSync(seaBlobPath).size;
  log(`SEA blob: ${(size2 / 1024 / 1024).toFixed(1)} MB`);

  // Inject SEA blob
  log('Copying Node binary...');
  fs.copyFileSync(process.execPath, binaryPath);

  if (isMac) {
    log('Removing macOS code signature...');
    spawnSync('codesign', ['--remove-signature', binaryPath], { stdio: 'pipe' });
  }

  log('Injecting SEA blob into binary...');
  const sentinel = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
  const postjectArgs = [
    '-y', 'postject',
    isWindows ? 'zavorth.exe' : 'zavorth',
    'NODE_SEA_BLOB',
    'sea-prep.blob',
    '--sentinel-fuse', sentinel,
  ];
  if (isMac) postjectArgs.push('--macho-segment-name', 'NODE_SEA');

  const postjectResult = spawnSync('npx', postjectArgs, {
    cwd: distStandalone,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 60000,
    shell: isWindows,
  });

  if (postjectResult.status !== 0) {
    fail(`SEA injection failed:\n${postjectResult.stderr || postjectResult.stdout}`);
  }

  if (isMac) {
    log('Re-signing macOS binary (ad-hoc)...');
    spawnSync('codesign', ['--sign', '-', binaryPath], { stdio: 'pipe' });
  }

  const finalSize = fs.statSync(binaryPath).size;
  success(`Binary created: ${binaryPath} (${(finalSize / 1024 / 1024).toFixed(1)} MB)`);

  console.log('');
  console.log(`${BOLD}╭──────────────────────────────────────────╮${RESET}`);
  console.log(`${BOLD}│    Zavorth Standalone Binary              │${RESET}`);
  console.log(`${BOLD}╰──────────────────────────────────────────╯${RESET}`);
  console.log('');
  console.log(`  Binary:   ${path.join(distStandalone, binaryName)}`);
  console.log(`  Platform: ${os.platform()}-${os.arch()}`);
  console.log(`  Size:     ${(finalSize / 1024 / 1024).toFixed(1)} MB`);
  console.log('');
  console.log(`  ${DIM}Note: Distribute the 'native/' folder alongside the binary.${RESET}`);
  console.log('');
  console.log(`  Verify:   ${isWindows ? '.\\dist-standalone\\zavorth.exe' : './dist-standalone/zavorth'} --version`);
  console.log('');
}

main().catch(e => fail(`Fatal error: ${e.message}`));