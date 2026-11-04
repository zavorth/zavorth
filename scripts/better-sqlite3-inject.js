// better-sqlite3 inject shim for SEA
// This runs at the very top of the bundle to patch the bindings module

const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');

// Patch Module._load to intercept better-sqlite3 and bindings
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'better-sqlite3') {
    return loadBetterSqlite3();
  }
  if (request === 'bindings') {
    return patchBindings();
  }
  return originalLoad.apply(this, arguments);
};

function patchBindings() {
  const originalBindings = Module._load('bindings', null, false);
  return function patchedBindings(name) {
    if (name === 'better_sqlite3.node') {
      const nativePath = findNativeAddon();
      if (nativePath) return nativePath;
    }
    return originalBindings.apply(this, arguments);
  };
}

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

function loadBetterSqlite3() {
  const nativePath = findNativeAddon();
  if (!nativePath) {
    throw new Error('Could not find better-sqlite3 native addon');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite3-'));
  const destPath = path.join(tmpDir, 'better_sqlite3.node');
  fs.copyFileSync(nativePath, destPath);
  Module.globalPaths.unshift(tmpDir);
  return Module._load('better-sqlite3', null, false);
}

const originalRequire = Module.prototype.require;
Module.prototype.require = function(id) {
  if (id === 'better-sqlite3') return loadBetterSqlite3();
  if (id === 'bindings') return patchBindings();
  return originalRequire.call(this, id);
};