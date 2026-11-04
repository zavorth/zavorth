// build-sea.js - Build script using esbuild JavaScript API with proper plugin

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const os = require('os');

const projectRoot = path.resolve(__dirname);
const distStandalone = path.join(projectRoot, 'dist-standalone');
const bundlePath = path.join(distStandalone, 'zavorth-bundle.cjs');
const seaConfigPath = path.join(distStandalone, 'sea-config.json');
const seaBlobPath = path.join(distStandalone, 'sea-prep.blob');
const isWindows = os.platform() === 'win32';
const binaryName = isWindows ? 'zavorth.exe' : 'zavorth';
const binaryPath = path.join(distStandalone, binaryName);

const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

function log(msg) {
  console.log(CYAN + '[compile]' + RESET + ' ' + msg);
}

function success(msg) {
  console.log(GREEN + '\u2705 ' + msg + RESET);
}

function fail(msg) {
  console.error(RED + '\u274c ' + msg + RESET);
  process.exit(1);
}

// Plugin to handle better-sqlite3 at runtime
const betterSqlite3Plugin = {
  name: 'better-sqlite3-runtime',
  setup: function(build) {
    // Mark better-sqlite3 as external
    build.onResolve({ filter: /^better-sqlite3$/ }, function() {
      return { path: 'better-sqlite3', external: true };
    });

    // Inject runtime shim at the top of the bundle
    build.onLoad({ filter: /.*/ }, function(args) {
      if (args.path.endsWith('zavorth-cli.js') || args.path.endsWith('zavorth-cli.ts')) {
        return fs.promises.readFile(args.path, 'utf8').then(function(contents) {
          // Prepend the better-sqlite3 runtime shim
          var shim = '\n' +
            '// better-sqlite3 runtime shim\n' +
            'const fs = require(\'fs\');\n' +
            'const path = require(\'path\');\n' +
            'const os = require(\'os\');\n' +
            'const Module = require(\'module\');\n\n' +
            'function findNativeAddon() {\n' +
            '  const candidates = [\n' +
            '    path.join(path.dirname(process.execPath), \'native\', \'better_sqlite3.node\'),\n' +
            '    path.join(__dirname, \'native\', \'better_sqlite3.node\'),\n' +
            '    path.join(process.cwd(), \'native\', \'better_sqlite3.node\'),\n' +
            '    path.join(process.execPath, \'..\', \'native\', \'better_sqlite3.node\')\n' +
            '  ];\n' +
            '  for (var i = 0; i < candidates.length; i++) {\n' +
            '    var p = candidates[i];\n' +
            '    if (require(\'fs\').existsSync(p)) return p;\n' +
            '  }\n' +
            '  return null;\n' +
            '}\n\n' +
            'var originalLoad = require(\'module\')._load;\n' +
            'require(\'module\')._load = function(request, parent, isMain) {\n' +
            '  if (request === \'better-sqlite3\') {\n' +
            '    var nativePath = (function() {\n' +
            '      var candidates = [\n' +
            '        path.join(path.dirname(process.execPath), \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(__dirname, \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(process.cwd(), \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(process.execPath, \'..\', \'native\', \'better_sqlite3.node\')\n' +
            '      ];\n' +
            '      for (var i = 0; i < candidates.length; i++) {\n' +
            '        var p = candidates[i];\n' +
            '        if (require(\'fs\').existsSync(p)) return p;\n' +
            '      }\n' +
            '      return null;\n' +
            '    })();\n' +
            '    if (!nativePath) {\n' +
            '      throw new Error(\'better-sqlite3 native addon not found\');\n' +
            '    }\n' +
            '    var tmpDir = require(\'fs\').mkdtempSync(require(\'path\').join(require(\'os\').tmpdir(), \'zavorth-sqlite3-\'));\n' +
            '    var destPath = path.join(tmpDir, \'better_sqlite3.node\');\n' +
            '    require(\'fs\').copyFileSync(nativePath, destPath);\n' +
            '    require(\'module\').globalPaths.unshift(tmpDir);\n' +
            '    return require(\'module\')._load(\'better-sqlite3\', null, false);\n' +
            '  }\n' +
            '  return originalLoad.apply(this, arguments);\n' +
            '};\n\n' +
            'var originalRequire = require(\'module\').prototype.require;\n' +
            'require(\'module\').prototype.require = function(id) {\n' +
            '  if (id === \'better-sqlite3\') {\n' +
            '    var nativePath = (function() {\n' +
            '      var candidates = [\n' +
            '        path.join(path.dirname(process.execPath), \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(__dirname, \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(process.cwd(), \'native\', \'better_sqlite3.node\'),\n' +
            '        path.join(process.execPath, \'..\', \'native\', \'better_sqlite3.node\')\n' +
            '      ];\n' +
            '      for (var i = 0; i < candidates.length; i++) {\n' +
            '        var p = candidates[i];\n' +
            '        if (require(\'fs\').existsSync(p)) return p;\n' +
            '      }\n' +
            '      return null;\n' +
            '    })();\n' +
            '    if (!nativePath) {\n' +
            '      throw new Error(\'better-sqlite3 native addon not found\');\n' +
            '    }\n' +
            '    var tmpDir = require(\'fs\').mkdtempSync(require(\'path\').join(require(\'os\').tmpdir(), \'zavorth-sqlite3-\'));\n' +
            '    var destPath = path.join(tmpDir, \'better_sqlite3.node\');\n' +
            '    require(\'fs\').copyFileSync(nativePath, destPath);\n' +
            '    require(\'module\').globalPaths.unshift(tmpDir);\n' +
            '    return require(\'module\')._load(\'better-sqlite3\', null, false);\n' +
            '  }\n' +
            '  return require(\'module\').prototype.require.apply(this, arguments);\n' +
            '};\n\n';
          return {
            contents: shim + contents,
            loader: 'ts',
          };
        });
      }
    });
  },
};

async function main() {
  // Preflight checks
  var nodeVersion = process.versions.node.split('.').map(Number);
  if (nodeVersion[0] < 20) {
    fail('Node >= 20 required for Single Executable Applications. Found: ' + process.version);
  }

  var cliEntry = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  if (!fs.existsSync(cliEntry)) {
    fail('dist/src/zavorth-cli.js not found. Run `npm run build` first.');
  }

  var esbuildBin = path.join(projectRoot, 'node_modules', 'esbuild', 'bin', 'esbuild');
  if (!fs.existsSync(esbuildBin)) {
    fail('esbuild not found. Run `npm install` first.');
  }

  log('Node ' + process.version + ' \u2014 preflight passed.');

  // Clean and create dist-standalone
  if (fs.existsSync(distStandalone)) {
    fs.rmSync(distStandalone, { recursive: true, force: true });
  }
  fs.mkdirSync(distStandalone, { recursive: true });

  // Build with esbuild using plugin
  log('Bundling with esbuild (with better-sqlite3 runtime plugin)...');

  try {
    await esbuild.build({
      entryPoints: [path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js')],
      bundle: true,
      platform: 'node',
      outfile: bundlePath,
      format: 'cjs',
      target: 'node20',
      external: [
        'better-sqlite3',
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
      ],
      logLevel: 'warning',
      plugins: [betterSqlite3Plugin],
    });
  } catch (e) {
    fail('esbuild failed: ' + e.message);
  }

  var size = fs.statSync(bundlePath).size;
  log('Bundle created: ' + (size / 1024 / 1024).toFixed(1) + ' MB');

  // Copy native addon
  log('Locating better-sqlite3 native addon...');
  var candidates = [
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node'),
    path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds', os.platform() + '-' + os.arch(), 'better_sqlite3.node'),
  ];

  var prebuildsDir = path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds');
  if (fs.existsSync(prebuildsDir)) {
    var dirs = fs.readdirSync(prebuildsDir);
    for (var i = 0; i < dirs.length; i++) {
      var dir = dirs[i];
      var fullDir = path.join(prebuildsDir, dir);
      if (fs.statSync(fullDir).isDirectory()) {
        var files = fs.readdirSync(fullDir);
        for (var j = 0; j < files.length; j++) {
          var file = files[j];
          if (file.endsWith('.node')) {
            candidates.push(path.join(fullDir, file));
          }
        }
      }
    }
  }

  var found = null;
  for (var i = 0; i < candidates.length; i++) {
    var candidate = candidates[i];
    if (fs.existsSync(candidate)) {
      found = candidate;
      break;
    }
  }

  if (!found) {
    log('\u26a0\ufe0f  better-sqlite3 native addon not found \u2014 binary will require it at runtime.');
  } else {
    var targetDir = path.join(distStandalone, 'native');
    fs.mkdirSync(targetDir, { recursive: true });
    var targetFile = path.join(targetDir, 'better_sqlite3.node');
    fs.copyFileSync(found, targetFile);
    log('Native addon copied: ' + path.relative(projectRoot, targetFile));
  }

  // Generate SEA blob
  log('Generating Node SEA configuration...');

  var seaConfig = {
    main: bundlePath,
    output: path.join(distStandalone, 'sea-prep.blob'),
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: true,
    assets: {
      'better_sqlite3.node': path.join(projectRoot, 'dist-standalone', 'native', 'better_sqlite3.node'),
    },
  };

  fs.writeFileSync(path.join(distStandalone, 'sea-config.json'), JSON.stringify(seaConfig, null, 2));

  log('Generating SEA preparation blob...');
  var result = spawnSync(process.execPath, ['--experimental-sea-config', path.join(distStandalone, 'sea-config.json')], {
    cwd: distStandalone,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 60000,
  });

  if (result.status !== 0) {
    fail('SEA blob generation failed:\n' + (result.stderr || result.stdout));
  }

  var seaBlobPath = path.join(distStandalone, 'sea-prep.blob');
  if (!fs.existsSync(seaBlobPath)) {
    fail('SEA blob was not generated.');
  }

  var size = fs.statSync(seaBlobPath).size;
  log('SEA blob: ' + (size / 1024 / 1024).toFixed(1) + ' MB');

  // Inject SEA blob
  log('Copying Node binary...');
  fs.copyFileSync(process.execPath, path.join(distStandalone, binaryName));

  if (os.platform() === 'darwin') {
    log('Removing macOS code signature...');
    spawnSync('codesign', ['--remove-signature', path.join(distStandalone, binaryName)], { stdio: 'pipe' });
  }

  log('Injecting SEA blob into binary...');
  var sentinel = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
  var postjectArgs = [
    '-y',
    'postject',
    isWindows ? 'zavorth.exe' : 'zavorth',
    'NODE_SEA_BLOB',
    'sea-prep.blob',
    '--sentinel-fuse', sentinel,
  ];
  if (os.platform() === 'darwin') {
    postjectArgs.push('--macho-segment-name', 'NODE_SEA');
  }

  var postjectResult = spawnSync('npx', postjectArgs, {
    cwd: distStandalone,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 60000,
    shell: isWindows,
  });

  if (postjectResult.status !== 0) {
    fail('SEA injection failed:\n' + (postjectResult.stderr || postjectResult.stdout));
  }

  if (os.platform() === 'darwin') {
    log('Re-signing macOS binary (ad-hoc)...');
    spawnSync('codesign', ['--sign', '-', path.join(distStandalone, binaryName)], { stdio: 'pipe' });
  }

  var binaryPathFull = path.join(distStandalone, binaryName);
  var size = fs.statSync(binaryPathFull).size;
  success('Binary created: ' + binaryPathFull + ' (' + (size / 1024 / 1024).toFixed(1) + ' MB)');

  console.log('');
  console.log(BOLD + '\u256d\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252b' + RESET);
  console.log(BOLD + '\u2502    Zavorth Standalone Binary              \u2502' + RESET);
  console.log(BOLD + '\u2517\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253b' + RESET);
  console.log('');
  console.log('  Binary:   ' + path.join(distStandalone, binaryName));
  console.log('  Platform: ' + os.platform() + '-' + os.arch());
  console.log('  Size:     ' + (size / 1024 / 1024).toFixed(1) + ' MB');
  console.log('');
  console.log('  ' + DIM + 'Note: Distribute the \'native/\' folder alongside the binary.' + RESET);
  console.log('');
  console.log('  Verify:   ' + (isWindows ? '.\\dist-standalone\\zavorth.exe' : './dist-standalone/zavorth') + ' --version');
  console.log('');
}

function log(msg) {
  console.log(CYAN + '[compile]' + RESET + ' ' + msg);
}

function success(msg) {
  console.log(GREEN + '\u2705 ' + msg + RESET);
}

function fail(msg) {
  console.error(RED + '\u274c ' + msg + RESET);
  process.exit(1);
}

main().catch(function(e) {
  fail('Fatal error: ' + e.message);
});