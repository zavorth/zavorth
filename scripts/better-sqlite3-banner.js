/**
 * Inject this at the top of the bundle to shim better-sqlite3
 */

const Module = require('module');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Store original require
const originalRequire = Module.prototype.require;

// Override require to intercept better-sqlite3
Module.prototype.require = function(id) {
  if (id === 'better-sqlite3') {
    // Setup native addon on first require
    if (!global.__zavorthSqlite3Setup) {
      global.__zavorthSqlite3Setup = true;
      
      // Find the native addon
      const seaDir = path.dirname(process.execPath);
      const nativePath = path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node');
      
      if (fs.existsSync(nativePath)) {
        // Create temp dir and copy native addon
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite3-'));
        const destPath = path.join(tmpDir, 'better_sqlite3.node');
        fs.copyFileSync(path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'), destPath);
        
        // Add to module paths
        Module.globalPaths.unshift(path.dirname(destPath));
      }
    }
    
    // Now require the actual module
    return originalRequire.call(this, 'better-sqlite3');
  }
  
  return originalRequire.call(this, id);
};

// Also patch Module._load for good measure
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'better-sqlite3') {
    // Ensure setup runs
    if (!global.__zavorthSqlite3Setup) {
      global.__zavorthSqlite3Setup = true;
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      
      const nativePath = path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node');
      if (fs.existsSync(nativePath)) {
        const tmpDir = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'zavorth-sqlite3-'));
        const destPath = path.join(tmpDir, 'better_sqlite3.node');
        fs.copyFileSync(path.join(path.dirname(process.execPath), 'native', 'better_sqlite3.node'), destPath);
        require('module').globalPaths.unshift(path.dirname(destPath));
      }
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};