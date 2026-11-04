/**
 * Esbuild plugin to fix Windows backslash paths in require/import statements.
 * Converts backslashes to forward slashes for esbuild compatibility.
 */

const fixPathsPlugin = {
  name: 'fix-paths',
  setup(build) {
    build.onResolve({ filter: /^\.+/ }, (args) => {
      // Normalize path separators to forward slashes
      const normalizedPath = args.path.replace(/\\/g, '/');
      if (normalizedPath !== args.path) {
        return {
          path: normalizedPath,
          external: false,
        };
      }
    });
  },
};

module.exports = { fixPathsPlugin };