// Replacement bindings module for SEA
// This replaces the original bindings module with a SEA-aware version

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
  } catch (e) {
    // node:sea not available
  }
  return null;
}

// Find native addon in sidecar (fallback)
function findNativeAddonFallback() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'),
    path.join(path.dirname(process.execPath), 'better_sqlite3.node'),
    path.join(process.cwd(), 'native', 'better_sqlite3.node'),
    path.join(process.cwd(), 'better_sqlite3.node'),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return null;
}

// Get native addon path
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
  if (!nativeAddonPath) {
    throw new Error('Could not find better-sqlite3 native addon');
  }
  return nativeAddonPath;
}

// Replacement bindings function
function bindings(name) {
  if (name === 'better_sqlite3.node') {
    return getNativeAddonPath();
  }
  
  // For other native modules, use the original bindings logic
  // This is a simplified version of the original bindings module
  const bindings = require('bindings');
  return bindings(name);
}

module.exports = bindings;