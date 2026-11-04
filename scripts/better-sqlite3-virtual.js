// Virtual better-sqlite3 module for Node.js SEA
// This completely replaces better-sqlite3 and loads the native addon directly
// from SEA asset or sidecar, bypassing the bindings module entirely

const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { fileURLToPath } = require('url');

// Load native addon from SEA asset
function loadNativeAddonFromSea() {
  try {
    const sea = require('node:sea');
    if (sea && sea.getAsset) {
      const assetBuffer = sea.getAsset('better_sqlite3.node');
      if (assetBuffer) {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite3-'));
        const destPath = path.join(tmpDir, 'better_sqlite3.node');
        fs.writeFileSync(destPath, assetBuffer);
        Module.globalPaths.unshift(tmpDir);
        return require(destPath);
      }
    }
  } catch (e) {
    // node:sea not available or asset not found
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
    path.join(__dirname, 'native', 'better_sqlite3.node'),
    path.join(__dirname, 'better_sqlite3.node'),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return null;
}

// Load the native addon
let nativeAddon = null;

function loadNativeAddon() {
  if (nativeAddon) return nativeAddon;

  // Try SEA asset first
  nativeAddon = loadNativeAddonFromSea();
  
  // Fallback to filesystem
  if (!nativeAddon) {
    const nativePath = findNativeAddonFallback();
    if (nativePath) {
      nativeAddon = require(nativePath);
    }
  }
  
  if (!nativeAddon) {
    throw new Error(
      'Could not find better-sqlite3 native addon (better_sqlite3.node). ' +
      'Tried SEA asset and sidecar locations.'
    );
  }

  return nativeAddon;
}

// Export a minimal better-sqlite3 compatible API
class Database {
  constructor(filename, options) {
    const native = loadNativeAddon();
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

// Export the Database class as default (matching better-sqlite3 API)
module.exports = Database;
module.exports.default = Database;