'use strict';

/**
 * Jest's CommonJS runtime refuses to require ESM on Node versions without its
 * native require(esm) integration, but the pinned Node 22 releases support
 * require(esm) themselves. Load the real SDK through Node's loader so the ACP
 * tests keep exercising the official implementation instead of a mock.
 */

const path = require('node:path');
const { createRequire } = require('node:module');

const packageJsonPath = require.resolve('@agentclientprotocol/sdk/package.json');
const nativeRequire = createRequire(packageJsonPath);
const entryPoint = path.join(path.dirname(packageJsonPath), 'dist', 'acp.js');

module.exports = nativeRequire(entryPoint);
