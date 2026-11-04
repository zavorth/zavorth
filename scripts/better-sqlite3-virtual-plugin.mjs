/**
 * Esbuild plugin that provides a virtual better-sqlite3 module for SEA.
 * This completely replaces better-sqlite3 and loads the native addon directly
 * from SEA asset or sidecar, bypassing the bindings module entirely.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read the virtual module template
const virtualModuleTemplate = fs.readFileSync(
  path.join(__dirname, 'better-sqlite3-virtual.js'),
  'utf8'
);

export const betterSqlite3VirtualPlugin = {
  name: 'better-sqlite3-virtual',
  setup(build) {
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: 'better-sqlite3',
      namespace: 'better-sqlite3-virtual',
    }));

    build.onLoad({ filter: /.*/, namespace: 'better-sqlite3-virtual' }, async () => {
      return { contents: virtualModuleTemplate, loader: 'js' };
    });
  },
};