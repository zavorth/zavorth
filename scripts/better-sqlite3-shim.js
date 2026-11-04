/**
 * Shim for better-sqlite3 in SEA environment.
 * Redirects require('better-sqlite3') to the embedded native addon.
 */

const fs = require('fs');
const path = require('path');

// This runs in the SEA context where the native addon is embedded as an asset
// We need to extract it and make it available for require()

// Get the path to the embedded native addon asset
function getNativeAddonPath() {
  try {
    // In SEA, assets are available via import.meta.resolve
    // But we're in a CommonJS context, so we need another approach
    
    // The asset is embedded in the SEA blob and extracted to a temp directory
    // We can find it by looking at the process.resourcesPath or similar
    
    // For Node.js SEA, the assets are extracted to a temporary directory
    // The path can be derived from the process.execPath
    
    const seaDir = path.dirname(process.execPath);
    const nativePath = path.join(seaDir, 'native', 'better_sqlite3.node');
    
    if (require('fs').existsSync(nativePath)) {
      return nativePath;
    }
    
    // Fallback: check common locations
    const possiblePaths = [
      path.join(__dirname, 'native', 'better_sqlite3.node'),
      path.join(process.cwd(), 'native', 'better_sqlite3.node'),
      path.join(process.execPath, '..', 'native', 'better_sqlite3.node'),
    ];
    
    for (const p of possiblePaths) {
      if (require('fs').existsSync(p)) {
        return p;
      }
    }
    
    return null;
  } catch (e) {
    return null;
  }
}

// Create a temporary copy of the native addon in a location Node.js can require
function setupNativeAddon() {
  const nativePath = getNativeAddonPath();
  if (!nativePath) {
    throw new Error('Could not find better-sqlite3 native addon');
  }
  
  // Create a temporary directory in the system temp folder
  const tmpDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'zavorth-sqlite3-'));
  const destPath = require('path').join(tmpDir, 'better_sqlite3.node');
  
  require('fs').copyFileSync(require('path').resolve(nativePath), destPath);
  
  // Add the temp directory to the module paths so require() can find it
  require('module').globalPaths.unshift(tmpDir);
  
  return tmpDir;
}

// Setup the native addon on module load
const tmpDir = setupNativeAddon();

// Export the native module
module.exports = require('better-sqlite3');