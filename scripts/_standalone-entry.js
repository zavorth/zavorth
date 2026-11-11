// Standalone entry point for esbuild bundle.
// Re-exports the Zavorth CLI without a shebang line (esbuild CJS does not allow shebangs).
//
// Also installs a Module._load hook so that relative requires which escape the
// dist/src/ tree (e.g. ../../services/HighRiskConfirmationService.js) can still
// be resolved at runtime from dist/src/. This avoids bundling every optional
// module while keeping the standalone distribution portable.

const fs = require('fs');
const path = require('path');
const Module = require('module');

const projectRoot = path.resolve(__dirname, '..');
const distSrc = path.join(projectRoot, 'dist', 'src');

const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  try {
    return originalLoad.apply(this, arguments);
  } catch (err) {
    if (err && err.code === 'MODULE_NOT_FOUND' && request.startsWith('..')) {
      // Resolve relative to dist/src/ root
      const rest = request.replace(/^(\.\.\/)+/, '');
      const candidate = path.join(distSrc, rest);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return originalLoad.call(this, candidate, parent, isMain);
      }
      // Try with .js extension
      const candidateJs = candidate + '.js';
      if (fs.existsSync(candidateJs) && fs.statSync(candidateJs).isFile()) {
        return originalLoad.call(this, candidateJs, parent, isMain);
      }
      // Try index.js inside directory
      const candidateIndex = path.join(candidate, 'index.js');
      if (fs.existsSync(candidateIndex) && fs.statSync(candidateIndex).isFile()) {
        return originalLoad.call(this, candidateIndex, parent, isMain);
      }
    }
    throw err;
  }
};

module.exports = require('../dist/src/zavorth-cli.js');
