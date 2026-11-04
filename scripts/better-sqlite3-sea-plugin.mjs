// Esbuild plugin to rewrite better-sqlite3 for SEA
// Replaces the bindings require with direct process.dlopen usage

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const betterSqlite3SeaPlugin = {
  name: 'better-sqlite3-sea',
  setup(build) {
    // Intercept better-sqlite3 and provide a SEA-compatible version
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: 'better-sqlite3',
      namespace: 'better-sqlite3-sea',
    }));

    build.onLoad({ filter: /.*/, namespace: 'better-sqlite3-sea' }, async () => {
      // Read the original better-sqlite3 module
      const originalPath = require.resolve('better-sqlite3');
      const originalSource = fs.readFileSync(originalPath, 'utf8');
      
      // Replace the bindings require with our SEA-compatible implementation
      const seaWrapper = `
// SEA wrapper for better-sqlite3
const fs = require('fs');
const path = require('path');
const os = require('os');
const { fileURLToPath } = require('url');

// Get native addon from SEA asset
function getNativeAddonBuffer() {
  try {
    const sea = require('node:sea');
    if (sea && sea.getAsset) {
      const asset = sea.getAsset('better_sqlite3.node');
      if (asset instanceof ArrayBuffer) {
        return Buffer.from(asset);
      }
      return asset;
    }
  } catch (e) {}
  return null;
}

function findNativeAddonFallback() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'),
    path.join(path.dirname(process.execPath), 'better_sqlite3.node'),
    path.join(process.cwd(), 'native', 'better_sqlite3.node'),
    path.join(process.cwd(), 'better_sqlite3.node'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

let nativeAddonPath = null;
function getNativeAddonPath() {
  if (nativeAddonPath) return nativeAddonPath;
  const assetBuffer = getNativeAddonBuffer();
  if (assetBuffer) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite3-'));
    nativeAddonPath = path.join(tmpDir, 'better_sqlite3.node');
    fs.writeFileSync(nativeAddonPath, assetBuffer);
    return nativeAddonPath;
  }
  nativeAddonPath = findNativeAddonFallback();
  if (!nativeAddonPath) throw new Error('Could not find better-sqlite3 native addon');
  return nativeAddonPath;
}

// Load native addon using process.dlopen
let nativeAddon = null;
function loadNativeAddon() {
  if (nativeAddon) return nativeAddon;
  const nativePath = getNativeAddonPath();
  const nativeModule = { exports: {} };
  process.dlopen(nativeModule, nativePath);
  nativeAddon = nativeModule.exports;
  return nativeAddon;
}

const native = loadNativeAddon();

${originalSource.replace(
  /const bindings = require\('bindings'\);/,
  '// bindings replaced for SEA'
).replace(
  /const native = bindings\('better_sqlite3\.node'\);/,
  '// native loaded via process.dlopen'
).replace(
  /module\.exports = .*;/,
  'module.exports = native.Database;'
)}
`;

      return { contents: seaWrapper, loader: 'js' };
    });
  },
};