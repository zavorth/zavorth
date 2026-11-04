// Esbuild plugin to rewrite the bindings module for SEA
// This replaces the bindings module's path resolution with our SEA-aware version

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read the replacement bindings module
const replacementBindings = fs.readFileSync(
  path.join(__dirname, 'bindings-replacement.js'),
  'utf8'
);

export const bindingsRewritePlugin = {
  name: 'bindings-rewrite',
  setup(build) {
    // Intercept the bindings module
    build.onResolve({ filter: /^bindings$/ }, () => ({
      path: 'bindings',
      namespace: 'bindings-replacement',
    }));

    build.onLoad({ filter: /.*/, namespace: 'bindings-replacement' }, async () => {
      return { contents: replacementBindings, loader: 'js' };
    });
  },
};