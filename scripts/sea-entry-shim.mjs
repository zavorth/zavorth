// Entry point for SEA binary - loads shim first, then CLI
require('./better-sqlite3-runtime-shim.js');
require('../dist/src/zavorth-cli.js');