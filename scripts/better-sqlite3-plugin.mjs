// Plugin to provide a virtual better-sqlite3 module that works in SEA
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const betterSqlite3Plugin = {
  name: 'better-sqlite3-virtual',
  setup(build) {
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: 'better-sqlite3',
      namespace: 'better-sqlite3-virtual',
    }));

    build.onLoad({ filter: /.*/, namespace: 'better-sqlite3-virtual' }, async () => {
      const contents = readFileSync(join(__dirname, 'better-sqlite3-virtual.js'), 'utf8');
      return { contents, loader: 'js' };
    });
  },
};

export { betterSqlite3Plugin };