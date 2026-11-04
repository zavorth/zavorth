// Esbuild plugin to inject the better-sqlite3 runtime shim at the very top of the bundle
// This runs BEFORE any other code in the bundle

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shimPath = path.join(__dirname, 'better-sqlite3-runtime-shim.js');
const shim = fs.readFileSync(shimPath, 'utf8');

export const betterSqlite3ShimPlugin = {
  name: 'better-sqlite3-shim',
  setup(build) {
    build.onLoad({ filter: /.*/ }, async (args) => {
      // Match the entry point - it could be the absolute path or relative
      if (args.path.includes('zavorth-cli.js') && args.path.endsWith('.js')) {
        const contents = await fs.promises.readFile(args.path, 'utf8');
        
        // Preserve shebang if present
        const shebangMatch = contents.match(/^#!.*\n/);
        const shebang = shebangMatch ? shebangMatch[0] : '';
        const rest = shebangMatch ? contents.slice(shebangMatch[0].length) : contents;
        
        // Prepend shim after shebang
        return { contents: shebang + shim + '\n' + rest, loader: 'js' };
      }
    });
  },
};