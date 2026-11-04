// ESM entry point for SEA binary
import Database from './better-sqlite3-esm.mjs';

// Make better-sqlite3 available globally for CommonJS modules
globalThis.__betterSqlite3Database = Database;

// Now load the CLI
import '../dist/src/zavorth-cli.js';