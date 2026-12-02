'use strict';

/**
 * `scripts/lib/strip-non-code.mjs` is a native ESM build helper. Jest's
 * CommonJS runtime cannot require ESM on Node versions without its native
 * require(esm) integration, but the pinned Node 22 releases support it.
 * Load the real module through Node's loader so the test still covers the
 * production implementation.
 */

const path = require('node:path');
const { createRequire } = require('node:module');

const nativeRequire = createRequire(__filename);
const modulePath = path.resolve(__dirname, '..', '..', 'scripts', 'lib', 'strip-non-code.mjs');

module.exports = nativeRequire(modulePath);
