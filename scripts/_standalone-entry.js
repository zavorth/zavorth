// Standalone entry point for the esbuild bundle.
// Re-exports the Zavorth CLI without a shebang line (esbuild CJS does not
// allow shebangs). All import resolution is done at build time; the bundle
// must not depend on dist/src or the build machine's directory layout.
module.exports = require('../dist/src/zavorth-cli.js');
