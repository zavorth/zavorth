// better-sqlite3 runtime shim for SEA - COMPREHENSIVE VERSION
// This runs at the very top of the bundle to replace bindings and better-sqlite3 modules
// Runs BEFORE any other module code in the bundle

const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { fileURLToPath } = require('url');

// Get native addon from SEA asset
function getNativeAddonBuffer() {
  try {
    const sea = require('node:sea');
    if (sea && sea.getAsset) {
      const asset = sea.getAsset('better_sqlite3.node');
      // SEA returns ArrayBuffer, convert to Buffer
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

// Get native addon path - writes SEA asset to temp file or uses fallback
let nativeAddonPath = null;
function getNativeAddonPath() {
  if (nativeAddonPath) return nativeAddonPath;

  // Try SEA asset first
  const assetBuffer = getNativeAddonBuffer();
  if (assetBuffer) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite3-'));
    nativeAddonPath = path.join(tmpDir, 'better_sqlite3.node');
    fs.writeFileSync(nativeAddonPath, assetBuffer);
    return nativeAddonPath;
  }

  // Fallback to sidecar
  nativeAddonPath = findNativeAddonFallback();
  if (!nativeAddonPath) {
    throw new Error('Could not find better-sqlite3 native addon');
  }
  return nativeAddonPath;
}

// Load the native addon using process.dlopen (works in SEA)
let nativeAddon = null;
function loadNativeAddon() {
  if (nativeAddon) return nativeAddon;
  
  const nativePath = getNativeAddonPath();
  
  // Use process.dlopen directly (works in SEA for native addons)
  const nativeModule = { exports: {} };
  process.dlopen(nativeModule, nativePath);
  nativeAddon = nativeModule.exports;
  
  return nativeAddon;
}

// ============================================================
// REPLACE MODULES AT THE TOP LEVEL - runs immediately
// ============================================================

// 1. Provide custom 'bindings' implementation (doesn't need original bindings module)
const patchedBindings = function(name) {
  if (name === 'better_sqlite3.node') {
    return getNativeAddonPath();
  }
  // For other bindings, throw an error (they shouldn't be needed)
  throw new Error(`bindings: unknown module ${name}`);
};

// Register patched bindings in module cache
Module._cache['bindings'] = { exports: patchedBindings, loaded: true };

// 2. Load native addon and provide 'better-sqlite3' implementation
const native = loadNativeAddon();

class Database {
  constructor(filename, options) {
    this.db = new native.Database(filename, options);
  }
  prepare(sql) { return this.db.prepare(sql); }
  exec(sql) { return this.db.exec(sql); }
  close() { return this.db.close(); }
  checkpoint() { return this.db.checkpoint(); }
  backup(filename) { return this.db.backup(filename); }
  serialize() { return this.db.serialize(); }
  interrupt() { return this.db.interrupt(); }
  function(name, options) { return this.db.function(name, options); }
  aggregate(name, options) { return this.db.aggregate(name, options); }
  table(name) { return this.db.table(name); }
  pragma(pragma) { return this.db.pragma(pragma); }
  get journal_mode() { return this.db.journal_mode; }
  set journal_mode(value) { this.db.journal_mode = value; }
  get defaultSafeIntegers() { return this.db.defaultSafeIntegers; }
  set defaultSafeIntegers(value) { this.db.defaultSafeIntegers = value; }
}

// Register better-sqlite3 in module cache
Module._cache['better-sqlite3'] = { exports: Database, loaded: true };
Module._cache['better-sqlite3/'] = { exports: Database, loaded: true };

// Also patch Module._load as fallback
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'better-sqlite3' || request === 'better-sqlite3/') {
    return Database;
  }
  if (request === 'bindings') {
    return patchedBindings;
  }
  return originalLoad.apply(this, arguments);
};

const originalRequire = Module.prototype.require;
Module.prototype.require = function(id) {
  if (id === 'better-sqlite3' || id === 'better-sqlite3/') return Database;
  if (id === 'bindings') return patchedBindings;
  return originalRequire.call(this, id);
};