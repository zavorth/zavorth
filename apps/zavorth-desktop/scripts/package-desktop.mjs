#!/usr/bin/env node
/**
 * Builds a self-contained portable Electron app for Windows.
 *
 * The renderer (`dist/`) and the Electron main/preload bundles
 * (`dist-electron/`) are self-contained because esbuild bundles every runtime
 * dependency except Electron itself and the native `node-pty` module, which
 * the terminal bridge loads dynamically at runtime. This script copies the
 * installed Electron runtime, renames its executable to `Zavorth Desktop.exe`, places
 * the built app under `resources/app`, and ships `node-pty` beside it so a
 * packaged install keeps real PTY sessions instead of silently degrading to
 * the pipe transport.
 *
 * It deliberately does not download or install anything: the Electron runtime
 * and `node-pty` must already be present in the workspace.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDist = path.join(appDir, 'node_modules', 'electron', 'dist');
const rendererDist = path.join(appDir, 'dist');
const mainDist = path.join(appDir, 'dist-electron');
const outputDir = path.join(appDir, 'release', 'Zavorth-win32-x64');
const appResources = path.join(outputDir, 'resources', 'app');

const requireFromDesktop = createRequire(path.join(appDir, 'package.json'));

function resolveNodePty() {
  try {
    const manifest = requireFromDesktop.resolve('node-pty/package.json');
    return path.dirname(fs.realpathSync(manifest));
  } catch (error) {
    throw new Error(
      `node-pty is not installed; a packaged desktop would lose PTY support: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function assertExists(target, label) {
  if (!fs.existsSync(target)) {
    throw new Error(`${label} not found: ${target}`);
  }
}

function directorySize(target) {
  let bytes = 0;
  let files = 0;
  const stack = [target];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolute);
      } else if (entry.isFile()) {
        bytes += fs.statSync(absolute).size;
        files += 1;
      }
    }
  }
  return { bytes, files };
}

assertExists(electronDist, 'Electron runtime');
assertExists(path.join(rendererDist, 'index.html'), 'Renderer build (run `npm run build` first)');
assertExists(path.join(mainDist, 'main.js'), 'Electron main bundle (run `npm run build` first)');

if (fs.existsSync(outputDir)) {
  fs.rmSync(outputDir, { recursive: true, force: true });
}
fs.mkdirSync(outputDir, { recursive: true });

fs.cpSync(electronDist, outputDir, { recursive: true });

const runtimeExe = path.join(outputDir, 'electron.exe');
const packagedExe = path.join(outputDir, 'Zavorth Desktop.exe');
if (!fs.existsSync(runtimeExe)) {
  throw new Error(`Electron runtime executable not found: ${runtimeExe}`);
}
fs.renameSync(runtimeExe, packagedExe);

// Electron resolves `resources/app` before `resources/default_app.asar`.
// Removing the default app keeps the package unambiguous.
const defaultApp = path.join(outputDir, 'resources', 'default_app.asar');
if (fs.existsSync(defaultApp)) {
  fs.rmSync(defaultApp, { force: true });
}

fs.mkdirSync(appResources, { recursive: true });
fs.cpSync(rendererDist, path.join(appResources, 'dist'), { recursive: true });
fs.cpSync(mainDist, path.join(appResources, 'dist-electron'), { recursive: true });

// The tray and window icons live beside the source app, and `app.getAppPath()`
// points at `resources/app` once packaged. Ship them so the tray is not silently
// missing in a portable build.
const assetsDir = path.join(appDir, 'assets');
if (fs.existsSync(assetsDir)) {
  fs.cpSync(assetsDir, path.join(appResources, 'assets'), { recursive: true });
}

// The terminal bridge requires `node-pty` at runtime, so the bundle cannot
// inline it. Ship only the Windows x64 runtime (JS + native prebuilds without
// debug symbols): `require('node-pty')` from dist-electron then resolves
// inside the package regardless of the process working directory.
const nodePtySource = resolveNodePty();
const nodePtyPrebuilds = path.join(nodePtySource, 'prebuilds', 'win32-x64');
assertExists(nodePtyPrebuilds, 'node-pty win32-x64 prebuilds');
const nodePtyTarget = path.join(appResources, 'node_modules', 'node-pty');
fs.mkdirSync(path.join(nodePtyTarget, 'prebuilds'), { recursive: true });
fs.cpSync(path.join(nodePtySource, 'lib'), path.join(nodePtyTarget, 'lib'), { recursive: true });
fs.cpSync(nodePtyPrebuilds, path.join(nodePtyTarget, 'prebuilds', 'win32-x64'), {
  recursive: true,
  filter: (source) => !source.endsWith('.pdb'),
});
fs.copyFileSync(path.join(nodePtySource, 'package.json'), path.join(nodePtyTarget, 'package.json'));
const nodePtyLicense = path.join(nodePtySource, 'LICENSE');
if (fs.existsSync(nodePtyLicense)) {
  fs.copyFileSync(nodePtyLicense, path.join(nodePtyTarget, 'LICENSE'));
}

// HUD window enumeration loads `get-windows` at runtime (external to the
// bundle). Ship a staged copy beside the app with lib/windows.js requiring
// the NAPI binding directly — the upstream file goes through
// @mapbox/node-pre-gyp, whose dependency chain we do not ship. The binding
// is NAPI, so one build serves Node and Electron alike.
function resolveGetWindows() {
  // get-windows 9.x exposes only its entry point through "exports", so the
  // package manifest subpath is not resolvable. Resolve the entry module and
  // derive the package root from it.
  const entry = requireFromDesktop.resolve('get-windows');
  return path.dirname(fs.realpathSync(entry));
}

const getWindowsSource = resolveGetWindows();
const getWindowsBinding = path.join(getWindowsSource, 'lib', 'binding', 'napi-9-win32-unknown-x64', 'node-get-windows.node');
assertExists(getWindowsBinding, 'get-windows win32-x64 binding (run its install script first)');
const getWindowsTarget = path.join(appResources, 'node_modules', 'get-windows');
fs.mkdirSync(path.join(getWindowsTarget, 'lib'), { recursive: true });
fs.cpSync(path.join(getWindowsSource, 'lib'), path.join(getWindowsTarget, 'lib'), { recursive: true });
fs.copyFileSync(path.join(getWindowsSource, 'index.js'), path.join(getWindowsTarget, 'index.js'));
fs.copyFileSync(path.join(getWindowsSource, 'package.json'), path.join(getWindowsTarget, 'package.json'));
fs.writeFileSync(
  path.join(getWindowsTarget, 'lib', 'windows.js'),
  [
    "import path from 'node:path';",
    "import fs from 'node:fs';",
    "import { fileURLToPath } from 'node:url';",
    "import { createRequire } from 'node:module';",
    'const __dirname = path.dirname(fileURLToPath(import.meta.url));',
    'const require = createRequire(import.meta.url);',
    "const bindingPath = path.join(__dirname, 'binding', 'napi-9-win32-unknown-x64', 'node-get-windows.node');",
    'const addon = fs.existsSync(bindingPath) ? require(bindingPath) : { getActiveWindow() {}, getOpenWindows() {} };',
    'export async function activeWindow() { return addon.getActiveWindow(); }',
    'export function activeWindowSync() { return addon.getActiveWindow(); }',
    'export function openWindows() { return addon.getOpenWindows(); }',
    'export function openWindowsSync() { return addon.getOpenWindows(); }',
    '',
  ].join('\n'),
  'utf8',
);

const sourcePackage = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
const packagedPackage = {
  name: sourcePackage.name,
  productName: sourcePackage.productName,
  version: sourcePackage.version,
  description: sourcePackage.description,
  main: 'dist-electron/main.js',
  type: 'module',
  private: true,
};
fs.writeFileSync(
  path.join(appResources, 'package.json'),
  `${JSON.stringify(packagedPackage, null, 2)}\n`,
  'utf8',
);

const size = directorySize(outputDir);
console.log(`[package-desktop] output=${outputDir}`);
console.log(`[package-desktop] executable=${packagedExe}`);
console.log(`[package-desktop] files=${size.files} bytes=${size.bytes}`);
