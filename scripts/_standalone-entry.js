// Standalone entry point for the esbuild bundle.
// Re-exports the Zavorth CLI without a shebang line (esbuild CJS does not
// allow shebangs). All import resolution is done at build time; the bundle
// must not depend on dist/src or the build machine's directory layout.
//
// With --zavorth-gateway-daemon the same bundle boots the gateway daemon
// (src/index.ts) instead of the CLI, so `zavorth serve` works standalone:
// both module graphs are statically reachable and therefore bundled, while
// only the selected branch executes at runtime.
if (process.argv.includes('--zavorth-gateway-daemon')) {
  require('../dist/src/index.js');
} else {
  module.exports = require('../dist/src/zavorth-cli.js');
}
