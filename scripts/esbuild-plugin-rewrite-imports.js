/**
 * Esbuild plugin to rewrite .js imports to .ts for TypeScript source files.
 * This allows esbuild to bundle TypeScript source directly while preserving
 * the .js import syntax used in the source code.
 */

const rewriteImportsPlugin = {
  name: 'rewrite-imports',
  setup(build) {
    build.onResolve({ filter: /\.js$/ }, (args) => {
      // Skip external packages and node_modules
      if (!args.path.startsWith('.') && !args.path.startsWith('/')) {
        return; // external package
      }
      // Rewrite .js to .ts for local imports
      const tsPath = args.path.replace(/\.js$/, '.ts');
      return {
        path: tsPath,
        external: false,
      };
    });
  },
};

module.exports = { rewriteImportsPlugin };